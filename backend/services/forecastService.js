import crypto from "crypto";
import Sale from "../models/Sale.js";
import Forecast from "../models/Forecast.js";
import Product from "../models/Product.js";
import CalendarPromotion from "../models/CalendarPromotion.js";
import { requestMlPrediction } from "./mlClient.js";
import { getSalesStatusSummary } from "./salesStatusService.js";
import { addDaysIso, diffDaysIso, todayIso } from "../utils/dateUtils.js";

/**
 * Retrieve actual chronological daily sales from MongoDB up to cutoffDate
 * (never predicted demand, never silently filling missing days with zero).
 */
export async function getActualSalesHistory(productId, limitDays = 90, cutoffDate = null) {
  const query = { product_id: productId };
  if (cutoffDate) {
    query.date = { $lte: cutoffDate };
  }
  const rows = await Sale.find(query).sort({ date: -1 }).limit(limitDays).lean();
  return rows.reverse();
}

/**
 * Check whether a product's actual historical sales are sufficiently complete
 * for lag-based and rolling-average demand forecasting.
 */
export function evaluateHistoryCompleteness(actualRows, cutoffDate) {
  const count = actualRows.length;
  if (count === 0) {
    return {
      is_sufficient: false,
      history_days: 0,
      missing_recent_days: 30,
      latest_product_sale_date: null,
      cutoff_date: cutoffDate,
      warning: "No actual sales history recorded yet. Add actual daily sales before relying on forecasts.",
    };
  }

  const latestProductSaleDate = actualRows[actualRows.length - 1].date;
  const windowStart = addDaysIso(cutoffDate, -29);
  const recentRows = actualRows.filter((r) => r.date >= windowStart && r.date <= cutoffDate);
  const expectedDays = Math.min(30, Math.max(1, diffDaysIso(actualRows[0].date, cutoffDate) + 1));
  const missingRecentDays = Math.max(0, expectedDays - recentRows.length);

  let warning = null;
  let isSufficient = true;

  if (count < 7) {
    isSufficient = false;
    warning = `Insufficient history (${count} day(s) recorded). At least 14–30 days of actual sales are recommended for lag_14/lag_30 features.`;
  } else if (count < 30) {
    warning = `Partial history (${count} day(s) available; 30 days recommended for full lag_30/avg_sales_30 calculation).`;
  } else if (missingRecentDays > 5) {
    warning = `${missingRecentDays} day(s) of actual sales are missing in the last 30 days up to ${cutoffDate}.`;
  } else if (latestProductSaleDate < cutoffDate) {
    const lagGap = diffDaysIso(latestProductSaleDate, cutoffDate);
    if (lagGap > 0) {
      warning = `Product's latest actual sale (${latestProductSaleDate}) is ${lagGap} day(s) behind shop cutoff (${cutoffDate}).`;
    }
  }

  return {
    is_sufficient: isSufficient,
    history_days: count,
    missing_recent_days: missingRecentDays,
    latest_product_sale_date: latestProductSaleDate,
    cutoff_date: cutoffDate,
    warning,
  };
}

/**
 * Retrieve active/planned calendar & promotion overrides for the forecast window.
 */
async function getCalendarOverrides(productId, startDate, horizonDays) {
  const endDate = addDaysIso(startDate, horizonDays);
  const rows = await CalendarPromotion.find({
    date: { $gte: startDate, $lte: endDate },
    $or: [{ product_id: null }, { product_id: productId }],
  }).lean();

  const byDate = new Map();
  for (const row of rows) {
    const existing = byDate.get(row.date) || {
      date: row.date,
      festival_name: "",
      is_festival: 0,
      promotion_active: 0,
      discount_percentage: 0,
    };
    if (row.is_festival) {
      existing.is_festival = 1;
      existing.festival_name = row.festival_name || existing.festival_name;
    }
    if (row.product_id || existing.promotion_active === 0) {
      existing.promotion_active = row.promotion_active ? 1 : 0;
      existing.discount_percentage = Number(row.discount_percentage || 0);
    }
    byDate.set(row.date, existing);
  }
  return Array.from(byDate.values());
}

/**
 * Compare stored historical forecasts against actual sales on overlapping dates.
 */
export async function computeForecastAccuracy(productId) {
  const [forecasts, sales] = await Promise.all([
    Forecast.find({ product_id: productId }).sort({ generated_at: -1 }).limit(300).lean(),
    Sale.find({ product_id: productId }).lean(),
  ]);

  const actualByDate = new Map(sales.map((s) => [s.date, Number(s.quantity_sold)]));
  const seenDates = new Set();
  const errors = [];

  for (const f of forecasts) {
    if (seenDates.has(f.forecast_date)) continue;
    if (actualByDate.has(f.forecast_date)) {
      seenDates.add(f.forecast_date);
      const actual = actualByDate.get(f.forecast_date);
      const pred = Number(f.predicted_demand);
      errors.push({ actual, pred, absErr: Math.abs(actual - pred), sqErr: (actual - pred) ** 2 });
    }
  }

  if (errors.length === 0) {
    return { matched_days: 0, mae: null, rmse: null };
  }

  const mae = errors.reduce((s, e) => s + e.absErr, 0) / errors.length;
  const rmse = Math.sqrt(errors.reduce((s, e) => s + e.sqErr, 0) / errors.length);
  return {
    matched_days: errors.length,
    mae: Math.round(mae * 100) / 100,
    rmse: Math.round(rmse * 100) / 100,
  };
}

/**
 * Determine forecast freshness relative to actual sales in MongoDB.
 */
export async function getForecastStatus(shopIdParam) {
  const salesStatus = await getSalesStatusSummary(shopIdParam);
  const productFilter = shopIdParam ? { shop_id: shopIdParam } : {};
  const products = await Product.find(productFilter).select("_id").lean();
  const productIds = products.map((p) => p._id);

  const latestSaleDoc = await Sale.findOne({ product_id: { $in: productIds } })
    .sort({ date: -1, updated_at: -1 })
    .lean();

  const latestForecast = await Forecast.findOne({
    product_id: { $in: productIds },
    forecast_horizon: 7,
  })
    .sort({ generated_at: -1 })
    .lean();

  // Check how many products have a forecast generated at or after the latest sale update
  const lastGeneratedAt = latestForecast?.generated_at || null;
  const latestCutoffUsed = latestForecast?.cutoff_date || null;
  const latestSaleUpdate = latestSaleDoc?.updated_at || salesStatus.latest_sale_updated_at;
  const completedCutoff = salesStatus.latest_completed_sales_date;
  const latestActualDate = salesStatus.latest_actual_sales_date;

  const tomorrow = addDaysIso(todayIso(), 1);
  const earliestBatchRow = latestForecast
    ? await Forecast.findOne({
        product_id: { $in: productIds },
        forecast_batch_id: latestForecast.forecast_batch_id,
      })
        .sort({ forecast_date: 1 })
        .lean()
    : null;

  let needsUpdate = false;
  let updateReason = "Forecasts are up to date with the latest recorded sales.";

  if (productIds.length === 0) {
    needsUpdate = false;
    updateReason = "Add products to start generating demand forecasts.";
  } else if (!latestForecast) {
    needsUpdate = true;
    updateReason = "No forecast batches have been generated yet.";
  } else if (earliestBatchRow && earliestBatchRow.forecast_date < tomorrow) {
    needsUpdate = true;
    updateReason = `A new day started (${todayIso()}) — regenerate forecasts starting tomorrow (${tomorrow}).`;
  } else if (
    latestSaleUpdate &&
    lastGeneratedAt &&
    new Date(latestSaleUpdate) > new Date(lastGeneratedAt)
  ) {
    needsUpdate = true;
    updateReason = "New actual sales were recorded after the last forecast was generated.";
  } else if (
    completedCutoff &&
    (!latestCutoffUsed || completedCutoff > latestCutoffUsed)
  ) {
    needsUpdate = true;
    updateReason = `Completed sales up to ${completedCutoff} are newer than the last forecast cutoff (${latestCutoffUsed || "initial"}).`;
  } else if (salesStatus.missing_dates_count > 0) {
    updateReason = `Forecast uses available previous sales (up to ${latestActualDate || completedCutoff || "N/A"}); ${salesStatus.missing_dates_count} past day(s) have missing sales.`;
  }

  return {
    latest_actual_sales_date: salesStatus.latest_actual_sales_date,
    latest_completed_sales_date: completedCutoff,
    last_forecast_generated_at: lastGeneratedAt ? new Date(lastGeneratedAt).toISOString() : null,
    latest_cutoff_used: latestCutoffUsed,
    model_version: latestForecast?.model_version || "lgbm-supermarket-v1",
    needs_update: needsUpdate,
    update_reason: updateReason,
    missing_dates_count: salesStatus.missing_dates_count,
  };
}

/**
 * Generate a recursive forecast via Python ML service using actual sales up to
 * the completed cutoff date and persist every daily prediction under a new
 * forecast_batch_id (preserving all older forecast batches).
 */
export async function generateAndStoreForecast({
  product,
  horizonDays = 7,
  startDate = null,
  cutoffDate = null,
  priceOverride = null,
  promotionActive = null,
  discountPercentage = null,
  eventActive = false,
  persist = true,
}) {
  // Determine max allowed historical date: today if finalized/complete, else yesterday
  let maxAllowedActualDate = cutoffDate;
  if (!maxAllowedActualDate) {
    const status = await getSalesStatusSummary(product.shop_id);
    const today = status.today || todayIso();
    const todayFinalized =
      status.today_status?.day_override === "finalized" ||
      status.today_status?.status === "complete";
    maxAllowedActualDate = todayFinalized ? today : addDaysIso(today, -1);
  }

  // Always retrieve this product's actual historical sales up to maxAllowedActualDate
  // (if particular dates are missing, forecasts are based on its available previous dates)
  const actualRows = await getActualSalesHistory(product._id, 90, maxAllowedActualDate);
  const lastProductActualDate = actualRows.length
    ? actualRows[actualRows.length - 1].date
    : maxAllowedActualDate;
  const effectiveCutoff = lastProductActualDate;
  const sufficiency = evaluateHistoryCompleteness(actualRows, effectiveCutoff);

  const resolvedStartDate = startDate || addDaysIso(todayIso(), 1);

  const calendarOverrides = await getCalendarOverrides(product._id, resolvedStartDate, horizonDays);

  const latestSale = actualRows.length ? actualRows[actualRows.length - 1] : null;
  const effectivePromo =
    promotionActive !== null
      ? Boolean(promotionActive)
      : Boolean(latestSale && Number(latestSale.discount_percentage) > 0);
  const effectiveDiscount =
    discountPercentage !== null
      ? Number(discountPercentage)
      : effectivePromo
        ? Number(latestSale?.discount_percentage || 0)
        : 0;

  const mlResponse = await requestMlPrediction({
    product_name: product.product_name,
    category: product.category,
    price: Number(priceOverride ?? product.price),
    horizon_days: Number(horizonDays),
    start_date: resolvedStartDate,
    promotion_active: effectivePromo,
    discount_percentage: effectiveDiscount,
    event_active: Boolean(eventActive),
    history: actualRows.map((r) => ({
      date: r.date,
      quantity_sold: Number(r.quantity_sold),
    })),
    calendar_overrides: calendarOverrides,
  });

  const forecastBatchId = crypto.randomUUID();
  const generatedAt = new Date();

  if (persist && mlResponse.daily_forecast?.length) {
    const docs = mlResponse.daily_forecast.map((d) => ({
      product_id: product._id,
      product_name: product.product_name,
      forecast_date: d.date,
      predicted_demand: d.predicted_demand,
      forecast_horizon: Number(horizonDays),
      generated_at: generatedAt,
      cutoff_date: effectiveCutoff,
      model_version: mlResponse.model_version,
      forecast_batch_id: forecastBatchId,
      day_of_week: d.day_of_week,
      is_weekend: d.is_weekend,
      is_festival: d.is_festival,
      festival_name: d.festival_name || "",
      days_until_festival: d.days_until_festival,
      temperature: d.temperature,
    }));
    await Forecast.insertMany(docs);
  }

  const accuracy = await computeForecastAccuracy(product._id);
  const last30Actuals = actualRows.slice(-30).map((r) => ({
    date: r.date,
    actual_units: Number(r.quantity_sold),
  }));

  return {
    forecast_batch_id: forecastBatchId,
    generated_at: generatedAt.toISOString(),
    cutoff_date: effectiveCutoff,
    last_product_actual_date: lastProductActualDate,
    data_sufficiency: sufficiency,
    model_version: mlResponse.model_version,
    horizon_days: mlResponse.horizon_days,
    start_date: mlResponse.start_date,
    expected_demand: mlResponse.expected_demand,
    avg_daily_demand: mlResponse.avg_daily_demand,
    peak_daily_demand: mlResponse.peak_daily_demand,
    daily_forecast: mlResponse.daily_forecast.map((d) => ({
      ...d,
      predicted_units: d.predicted_demand,
    })),
    historical: last30Actuals,
    model_metrics: mlResponse.model_metrics,
    accuracy_vs_actual: accuracy,
  };
}
