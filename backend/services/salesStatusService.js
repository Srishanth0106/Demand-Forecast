import Product from "../models/Product.js";
import Sale from "../models/Sale.js";
import DailySalesStatus from "../models/DailySalesStatus.js";
import Shop from "../models/Shop.js";
import { addDaysIso, dateToLocalIso, diffDaysIso, todayIso } from "../utils/dateUtils.js";

/**
 * Inspect actual daily sales and day-level status (recorded / confirmed_zero /
 * partial / missing / closed / in_progress) to determine missing dates and the
 * latest valid completed cutoff date for forecasting.
 */
export async function getSalesStatusSummary(shopIdParam) {
  const shopDoc = shopIdParam
    ? await Shop.findById(shopIdParam).select("_id created_at").lean()
    : await Shop.findOne().sort({ created_at: 1 }).select("_id created_at").lean();
  const shopId = shopDoc?._id || shopIdParam;

  const products = await Product.find(shopId ? { shop_id: shopId } : {})
    .select("_id product_name category price cost_price")
    .sort({ product_name: 1 })
    .lean();
  const totalProducts = products.length;
  const productIds = products.map((p) => p._id);

  const today = todayIso();
  const shopCreatedDate = dateToLocalIso(shopDoc?.created_at) || today;

  const [latestSaleDoc, dateAgg, dayStatusDocs] = await Promise.all([
    Sale.findOne({ product_id: { $in: productIds } }).sort({ date: -1, updated_at: -1 }).lean(),
    Sale.aggregate([
      { $match: { product_id: { $in: productIds } } },
      {
        $group: {
          _id: "$date",
          recorded_count: {
            $sum: { $cond: [{ $ne: ["$status", "confirmed_zero"] }, 1, 0] },
          },
          confirmed_zero_count: {
            $sum: { $cond: [{ $eq: ["$status", "confirmed_zero"] }, 1, 0] },
          },
          total_entries: { $sum: 1 },
          last_updated: { $max: "$updated_at" },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    DailySalesStatus.find(shopId ? { shop_id: shopId } : {}).lean(),
  ]);

  const aggByDate = new Map(dateAgg.map((d) => [d._id, d]));
  const dayStatusByDate = new Map(dayStatusDocs.map((s) => [s.date, s]));

  const latestActualSalesDate = latestSaleDoc?.date || null;
  const earliestActualSalesDate = dateAgg.length > 0 ? dateAgg[0]._id : null;
  const hasPreRegistrationHistory = Boolean(
    earliestActualSalesDate && earliestActualSalesDate < shopCreatedDate
  );

  // Never scan or flag missing days before the shop's registration date unless
  // historical sales before registration were explicitly seeded or imported.
  const lookbackStart = addDaysIso(today, -14);
  const rawScanStart =
    latestActualSalesDate && latestActualSalesDate < lookbackStart
      ? addDaysIso(latestActualSalesDate, -2)
      : lookbackStart;
  const scanStart =
    hasPreRegistrationHistory || rawScanStart >= shopCreatedDate
      ? rawScanStart
      : shopCreatedDate;

  const spanDays = Math.min(45, Math.max(0, diffDaysIso(scanStart, today)));
  const dailyBreakdown = [];

  for (let i = 0; i <= spanDays; i++) {
    const d = addDaysIso(scanStart, i);
    const agg = aggByDate.get(d);
    const ds = dayStatusByDate.get(d);

    const recordedCount = agg?.recorded_count || 0;
    const confirmedZeroCount = agg?.confirmed_zero_count || 0;
    const totalEntered = recordedCount + confirmedZeroCount;
    const missingCount = Math.max(0, totalProducts - totalEntered);

    let dayState = "missing";
    if (ds?.status === "closed") {
      dayState = "closed";
    } else if (totalProducts > 0 && missingCount === 0) {
      dayState = "complete";
    } else if (d === today && ds?.status !== "finalized") {
      dayState = "in_progress";
    } else if (d === today && ds?.status === "finalized") {
      dayState = totalEntered > 0 ? "complete" : "missing";
    } else if (totalEntered > 0 && missingCount > 0) {
      dayState = "partial";
    } else {
      dayState = "missing";
    }

    dailyBreakdown.push({
      date: d,
      status: dayState,
      day_override: ds?.status || "open",
      recorded_count: recordedCount,
      confirmed_zero_count: confirmedZeroCount,
      missing_count: ds?.status === "closed" ? 0 : missingCount,
      total_products: totalProducts,
      note: ds?.note || "",
    });
  }

  // Latest completed actual sales date:
  // Never assume today is complete unless all products are recorded/confirmed zero or finalized.
  let latestCompletedSalesDate = null;
  for (let i = dateAgg.length - 1; i >= 0; i--) {
    const row = dateAgg[i];
    if (row._id > today) continue;
    const ds = dayStatusByDate.get(row._id);
    if (row._id === today && ds?.status !== "finalized" && row.total_entries < totalProducts) {
      continue;
    }
    if (row.total_entries >= totalProducts && totalProducts > 0) {
      latestCompletedSalesDate = row._id;
      break;
    }
  }
  // Fallback if partial history exists without 100% of products on a single day
  if (!latestCompletedSalesDate) {
    const pastRows = dateAgg.filter((r) => {
      if (r._id > today) return false;
      const ds = dayStatusByDate.get(r._id);
      if (r._id === today && ds?.status !== "finalized") return false;
      return r.total_entries > 0;
    });
    if (pastRows.length > 0) {
      latestCompletedSalesDate = pastRows[pastRows.length - 1]._id;
    }
  }

  // Missing completed dates strictly before today and not before registration day
  // (unless historical sales existed before registration). When no products exist yet,
  // nothing can be missing.
  let missingAnchor = latestCompletedSalesDate
    ? addDaysIso(latestCompletedSalesDate, 1)
    : hasPreRegistrationHistory
      ? addDaysIso(today, -7)
      : shopCreatedDate;
  if (!hasPreRegistrationHistory && missingAnchor < shopCreatedDate) {
    missingAnchor = shopCreatedDate;
  }

  const missingDates =
    totalProducts === 0
      ? []
      : dailyBreakdown.filter(
          (d) =>
            d.date >= missingAnchor &&
            d.date < today &&
            (d.status === "missing" || d.status === "partial")
        );

  const todayEntry = dailyBreakdown.find((d) => d.date === today) || {
    date: today,
    status: "in_progress",
    recorded_count: 0,
    confirmed_zero_count: 0,
    missing_count: totalProducts,
    total_products: totalProducts,
  };

  return {
    today,
    total_products: totalProducts,
    latest_actual_sales_date: latestActualSalesDate,
    latest_completed_sales_date: latestCompletedSalesDate,
    today_status: todayEntry,
    missing_dates: missingDates,
    missing_dates_count: missingDates.length,
    products_missing_on_latest_gap:
      missingDates.length > 0 ? missingDates[missingDates.length - 1].missing_count : 0,
    recent_days: dailyBreakdown.slice(-14),
    latest_sale_updated_at: latestSaleDoc?.updated_at || null,
  };
}

/**
 * Return per-product sales status for a single selected date so the Daily Sales
 * Entry UI can display existing records (for editing) alongside missing ones.
 */
export async function getDailyProductSalesSheet(shopIdParam, dateStr) {
  let shopId = shopIdParam;
  if (!shopId) {
    const firstShop = await Shop.findOne().sort({ created_at: 1 }).lean();
    shopId = firstShop?._id;
  }

  const products = await Product.find(shopId ? { shop_id: shopId } : {})
    .sort({ product_name: 1 })
    .lean();

  const [sales, dayStatus] = await Promise.all([
    Sale.find({
      product_id: { $in: products.map((p) => p._id) },
      date: dateStr,
    }).lean(),
    shopId ? DailySalesStatus.findOne({ shop_id: shopId, date: dateStr }).lean() : null,
  ]);

  const saleByPid = new Map(sales.map((s) => [s.product_id.toString(), s]));

  const rows = products.map((p) => {
    const pid = p._id.toString();
    const sale = saleByPid.get(pid);
    return {
      product_id: pid,
      product_name: p.product_name,
      category: p.category,
      default_price: p.price,
      sale_id: sale?._id?.toString() || null,
      quantity_sold: sale ? sale.quantity_sold : null,
      selling_price: sale ? sale.selling_price : p.price,
      discount_percentage: sale ? sale.discount_percentage : 0,
      revenue: sale ? sale.revenue : 0,
      status: sale ? sale.status : "not_entered",
      is_zero_confirmed: Boolean(sale?.is_zero_confirmed),
    };
  });

  const recordedCount = rows.filter((r) => r.status === "recorded").length;
  const confirmedZeroCount = rows.filter((r) => r.status === "confirmed_zero").length;
  const missingCount = rows.filter((r) => r.status === "not_entered").length;

  return {
    date: dateStr,
    day_status: dayStatus?.status || "open",
    note: dayStatus?.note || "",
    summary: {
      total_products: rows.length,
      recorded_count: recordedCount,
      confirmed_zero_count: confirmedZeroCount,
      missing_count: missingCount,
    },
    rows,
  };
}
