/**
 * Sales Analysis Tool (backend/ai-service/tools/salesTools.js)
 *
 * Why this tool exists:
 * Answers questions about actual historical sales across days, weeks, months,
 * products, and categories ("What were my total sales yesterday?", "Compare
 * milk and curd sales", "Which products sold the most this month?").
 *
 * How it interacts with MongoDB:
 * Queries ONLY the `Sale` collection (actual recorded sales — never predicted
 * demand from `Forecast`) joined with `Product` for `shop_id` scoping and
 * `cost_price` profit math. Also checks `getSalesStatusSummary` so missing
 * sales dates are reported honestly rather than treated as zero.
 *
 * When the agent calls it:
 * LangChain invokes `get_sales_analysis` whenever the user asks about past/actual
 * sales, revenue, profit, top-sellers, slow-movers, category performance, or trends.
 */
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import Sale from "../../models/Sale.js";
import Product from "../../models/Product.js";
import { addDaysIso, todayIso } from "../../utils/dateUtils.js";
import { getSalesStatusSummary } from "../../services/salesStatusService.js";
import {
  findMatchingProducts,
  findMultipleProducts,
  resolveShopId,
} from "../utils/productMatcher.js";

function resolveDateRange(period, startDate, endDate) {
  const today = todayIso();
  if (period === "custom" && (startDate || endDate)) {
    return {
      start: startDate || "2000-01-01",
      end: endDate || today,
      label: `${startDate || "start"} to ${endDate || today}`,
    };
  }
  if (period === "today") {
    return { start: today, end: today, label: `today (${today})` };
  }
  if (period === "yesterday") {
    const y = addDaysIso(today, -1);
    return { start: y, end: y, label: `yesterday (${y})` };
  }
  if (period === "last_7_days") {
    return { start: addDaysIso(today, -6), end: today, label: "last 7 days" };
  }
  if (period === "this_month") {
    return { start: `${today.slice(0, 7)}-01`, end: today, label: "this month" };
  }
  if (period === "all") {
    return { start: "2000-01-01", end: today, label: "all recorded history" };
  }
  // Default: last_30_days
  return { start: addDaysIso(today, -29), end: today, label: "last 30 days" };
}

export const getSalesAnalysisTool = tool(
  async ({ shopId, productNames, category, period, startDate, endDate, mode, limit }) => {
    try {
      const resolvedShopId = await resolveShopId(shopId);
      const activeMode = mode || (productNames?.length > 1 ? "compare" : "summary");
      const activePeriod = period || "last_30_days";
      const range = resolveDateRange(activePeriod, startDate, endDate);
      const maxItems = limit || 15;

      // 1. Resolve products scoped to shop
      let products = [];
      let queryBreakdown = [];
      if (productNames && productNames.length > 0) {
        if (productNames.length === 1) {
          const single = await findMatchingProducts({
            shopId: resolvedShopId,
            query: productNames[0],
            category: category || "",
            limit: maxItems,
          });
          products = single.products;
          queryBreakdown = [{ query: productNames[0], matched_names: products.map((p) => p.product_name) }];
        } else {
          const multi = await findMultipleProducts({
            shopId: resolvedShopId,
            queries: productNames,
          });
          products = multi.products;
          queryBreakdown = multi.perQueryResults;
        }
        if (products.length === 0) {
          return JSON.stringify({
            found: 0,
            message: `No matching products found for: ${productNames.join(", ")}.`,
          });
        }
      } else {
        const filter = resolvedShopId ? { shop_id: resolvedShopId } : {};
        if (category) filter.category = { $regex: category.trim(), $options: "i" };
        products = await Product.find(filter).sort({ product_name: 1 }).lean();
      }

      const productById = new Map(products.map((p) => [p._id.toString(), p]));
      const productIds = products.map((p) => p._id);

      // 2. Query actual sales records within the date range
      const salesRows = await Sale.find({
        product_id: { $in: productIds },
        date: { $gte: range.start, $lte: range.end },
      })
        .sort({ date: 1 })
        .lean();

      // Check missing sales status if the requested date range has 0 or partial records
      const salesStatus = await getSalesStatusSummary(resolvedShopId);

      if (salesRows.length === 0) {
        return JSON.stringify({
          period: range.label,
          date_range: { start: range.start, end: range.end },
          records_found: 0,
          message: `No actual sales records were found in MongoDB for ${range.label}.`,
          latest_actual_sales_date: salesStatus.latest_actual_sales_date,
          missing_dates: salesStatus.missing_dates.map((m) => m.date),
        });
      }

      // 3. Aggregate per product, per category, and per day
      const byProduct = new Map();
      const byCategory = new Map();
      const byDate = new Map();
      let totalUnits = 0;
      let totalRevenue = 0;
      let totalProfit = 0;

      for (const s of salesRows) {
        const pid = s.product_id.toString();
        const prod = productById.get(pid);
        const qty = Number(s.quantity_sold || 0);
        const rev = Number(s.revenue || 0);
        const cost = qty * Number(prod?.cost_price ?? (prod?.price || 0) * 0.74);
        const prof = rev - cost;

        totalUnits += qty;
        totalRevenue += rev;
        totalProfit += prof;

        const pEntry = byProduct.get(pid) || {
          product_name: prod?.product_name || s.product_name,
          category: prod?.category || "Unknown",
          units_sold: 0,
          revenue: 0,
          profit: 0,
          days_recorded: 0,
        };
        pEntry.units_sold += qty;
        pEntry.revenue += rev;
        pEntry.profit += prof;
        pEntry.days_recorded += 1;
        byProduct.set(pid, pEntry);

        const cat = prod?.category || "Unknown";
        const cEntry = byCategory.get(cat) || { category: cat, units_sold: 0, revenue: 0, profit: 0 };
        cEntry.units_sold += qty;
        cEntry.revenue += rev;
        cEntry.profit += prof;
        byCategory.set(cat, cEntry);

        const dEntry = byDate.get(s.date) || { date: s.date, units_sold: 0, revenue: 0 };
        dEntry.units_sold += qty;
        dEntry.revenue += rev;
        byDate.set(s.date, dEntry);
      }

      const productList = Array.from(byProduct.values()).map((p) => ({
        ...p,
        units_sold: Math.round(p.units_sold * 10) / 10,
        revenue: Math.round(p.revenue * 100) / 100,
        profit: Math.round(p.profit * 100) / 100,
        avg_daily_units: p.days_recorded > 0 ? Math.round((p.units_sold / p.days_recorded) * 10) / 10 : 0,
      }));

      // Trend calculation: compare first half vs second half of daily totals in range
      const dailyTotals = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
      let trendInfo = null;
      if (dailyTotals.length >= 4) {
        const mid = Math.floor(dailyTotals.length / 2);
        const firstHalf = dailyTotals.slice(0, mid);
        const secondHalf = dailyTotals.slice(mid);
        const firstAvg = firstHalf.reduce((s, d) => s + d.units_sold, 0) / firstHalf.length;
        const secondAvg = secondHalf.reduce((s, d) => s + d.units_sold, 0) / secondHalf.length;
        const pct = firstAvg > 0 ? Math.round(((secondAvg - firstAvg) / firstAvg) * 1000) / 10 : 0;
        trendInfo = {
          direction: pct > 3 ? "increasing" : pct < -3 ? "decreasing" : "stable",
          change_pct: pct,
          earlier_daily_avg_units: Math.round(firstAvg * 10) / 10,
          recent_daily_avg_units: Math.round(secondAvg * 10) / 10,
        };
      }

      let rankedProducts = productList;
      if (activeMode === "slow_moving") {
        rankedProducts = [...productList].sort((a, b) => a.units_sold - b.units_sold);
      } else {
        rankedProducts = [...productList].sort((a, b) => b.units_sold - a.units_sold);
      }

      const categories = Array.from(byCategory.values())
        .map((c) => ({
          ...c,
          units_sold: Math.round(c.units_sold * 10) / 10,
          revenue: Math.round(c.revenue * 100) / 100,
          profit: Math.round(c.profit * 100) / 100,
        }))
        .sort((a, b) => b.revenue - a.revenue);

      // Pre-compute group totals per requested query (e.g., "milk" vs "bread") so the LLM never does arithmetic
      const comparisonGroups =
        queryBreakdown.length > 1
          ? queryBreakdown.map((grp) => {
              const nameSet = new Set(grp.matched_names);
              const items = productList.filter((p) => nameSet.has(p.product_name));
              const units = items.reduce((s, p) => s + p.units_sold, 0);
              const rev = items.reduce((s, p) => s + p.revenue, 0);
              const prof = items.reduce((s, p) => s + p.profit, 0);
              const days = items.length ? Math.max(...items.map((p) => p.days_recorded)) : 0;
              return {
                query: grp.query,
                matched_products: items.map((p) => p.product_name),
                total_units_sold: Math.round(units * 10) / 10,
                total_revenue: Math.round(rev * 100) / 100,
                total_profit: Math.round(prof * 100) / 100,
                avg_daily_units: days > 0 ? Math.round((units / days) * 10) / 10 : 0,
              };
            })
          : undefined;

      return JSON.stringify({
        mode: activeMode,
        period: range.label,
        date_range: { start: range.start, end: range.end },
        totals: {
          products_with_sales: productList.length,
          total_units_sold: Math.round(totalUnits * 10) / 10,
          total_revenue: Math.round(totalRevenue * 100) / 100,
          total_profit: Math.round(totalProfit * 100) / 100,
          days_with_records: dailyTotals.length,
        },
        comparison_by_query: comparisonGroups,
        trend: trendInfo,
        products: rankedProducts.slice(0, maxItems),
        by_category: activeMode === "by_category" || activeMode === "summary" ? categories : undefined,
        recent_daily_totals: activeMode === "trend" ? dailyTotals.slice(-14) : undefined,
        latest_actual_sales_date: salesStatus.latest_actual_sales_date,
      });
    } catch (error) {
      console.error("[get_sales_analysis] error:", error);
      return JSON.stringify({ error: "Unable to analyze sales records right now." });
    }
  },
  {
    name: "get_sales_analysis",
    description:
      "Analyze actual historical sales from MongoDB Sale collection (never forecasts). Supports daily/weekly/monthly/custom periods, specific or multiple products, comparisons, top-selling, slow-moving, category breakdown, and sales trends.",
    schema: z.object({
      productNames: z
        .array(z.string())
        .optional()
        .describe("Optional product names to inspect or compare, e.g. ['milk', 'curd']"),
      category: z.string().optional().describe("Optional category filter"),
      period: z
        .enum(["today", "yesterday", "last_7_days", "last_30_days", "this_month", "all", "custom"])
        .optional()
        .describe("Time window for actual sales analysis (default last_30_days)"),
      startDate: z.string().optional().describe("Custom start date YYYY-MM-DD"),
      endDate: z.string().optional().describe("Custom end date YYYY-MM-DD"),
      mode: z
        .enum(["summary", "product", "compare", "top_selling", "slow_moving", "by_category", "trend"])
        .optional()
        .describe("Type of sales breakdown to return"),
      limit: z.number().optional().describe("Max products to include (default 15)"),
    }),
  }
);

export default getSalesAnalysisTool;
