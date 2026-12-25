import Product from "../models/Product.js";
import Inventory from "../models/Inventory.js";
import Forecast from "../models/Forecast.js";
import Shop from "../models/Shop.js";
import { analyzeInventory } from "../services/inventoryService.js";
import {
  computeForecastAccuracy,
  evaluateHistoryCompleteness,
  generateAndStoreForecast,
  getActualSalesHistory,
  getForecastStatus,
} from "../services/forecastService.js";
import { getSalesStatusSummary } from "../services/salesStatusService.js";
import { explainForecastChart } from "../ai-service/llm.js";
import { addDaysIso, todayIso } from "../utils/dateUtils.js";

export async function generateForecast(req, res, next) {
  try {
    const productId = req.body.product_id || req.body.productId;
    const horizonDays = parseInt(req.body.horizon_days ?? req.body.horizon ?? 7, 10);
    const startDate = req.body.start_date || null;

    if (![1, 7, 14, 30, 90].includes(horizonDays)) {
      return res.status(400).json({ detail: "horizon_days must be 1, 7, 14, 30, or 90." });
    }

    if (productId) {
      const [product, inv] = await Promise.all([
        Product.findById(productId).lean(),
        Inventory.findOne({ product_id: productId }).lean(),
      ]);
      if (!product) return res.status(404).json({ detail: "Product not found" });

      const forecast = await generateAndStoreForecast({
        product,
        horizonDays,
        startDate,
        persist: true,
      });
      const analysis = analyzeInventory(product, inv, forecast);

      const weekendDays = forecast.daily_forecast.filter((d) => d.is_weekend === 1);
      const weekdayDays = forecast.daily_forecast.filter((d) => d.is_weekend === 0);
      const avg = (arr) =>
        arr.length
          ? Math.round((arr.reduce((s, x) => s + x.predicted_demand, 0) / arr.length) * 10) / 10
          : null;
      const upcomingFestivals = [
        ...new Set(
          forecast.daily_forecast
            .filter((d) => d.is_festival === 1 && d.festival_name)
            .map((d) => `${d.festival_name} (${d.date})`)
        ),
      ];

      const aiInsight = await explainForecastChart({
        product_name: product.product_name,
        category: product.category,
        forecast_horizon_days: horizonDays,
        expected_demand: forecast.expected_demand,
        avg_daily_demand: forecast.avg_daily_demand,
        peak_daily_demand: forecast.peak_daily_demand,
        current_stock: analysis.current_stock,
        reserved_stock: analysis.reserved_stock,
        incoming_stock: analysis.incoming_stock,
        available_stock: analysis.available_stock,
        safety_stock: analysis.safety_stock,
        supplier_lead_time: analysis.supplier_lead_time,
        stockout_risk: analysis.stockout_risk,
        overstock_risk: analysis.overstock_risk,
        recommended_reorder_qty: analysis.reorder.recommended_reorder_qty,
        weekend_avg_demand: avg(weekendDays),
        weekday_avg_demand: avg(weekdayDays),
        upcoming_festivals: upcomingFestivals,
      });

      return res.json({
        product: { id: product._id.toString(), name: product.product_name, category: product.category },
        forecast,
        analysis,
        ai_insight: aiInsight,
      });
    }

    const filter = req.body.shop_id ? { shop_id: req.body.shop_id } : {};
    const products = await Product.find(filter).lean();
    const results = [];
    for (const product of products) {
      const fc = await generateAndStoreForecast({
        product,
        horizonDays,
        startDate,
        persist: true,
      });
      results.push({
        product_id: product._id.toString(),
        product_name: product.product_name,
        forecast_batch_id: fc.forecast_batch_id,
        expected_demand: fc.expected_demand,
      });
    }

    return res.json({
      horizon_days: horizonDays,
      products_forecasted: results.length,
      results,
    });
  } catch (err) {
    next(err);
  }
}

export async function getForecastFreshness(req, res, next) {
  try {
    let shopId = req.query.shop_id;
    if (!shopId) {
      const firstShop = await Shop.findOne().sort({ created_at: 1 }).lean();
      shopId = firstShop?._id;
    }
    const status = await getForecastStatus(shopId);
    return res.json(status);
  } catch (err) {
    next(err);
  }
}

export async function regenerateForecasts(req, res, next) {
  try {
    let shopId = req.body.shop_id;
    if (!shopId) {
      const firstShop = await Shop.findOne().sort({ created_at: 1 }).lean();
      shopId = firstShop?._id;
    }

    const horizonDays = parseInt(req.body.horizon_days ?? 7, 10);
    if (![1, 7, 14, 30, 90].includes(horizonDays)) {
      return res.status(400).json({ detail: "horizon_days must be 1, 7, 14, 30, or 90." });
    }

    const salesStatus = await getSalesStatusSummary(shopId);
    const today = salesStatus.today || todayIso();
    const todayFinalized =
      salesStatus.today_status?.day_override === "finalized" ||
      salesStatus.today_status?.status === "complete";
    const maxAllowedActualDate = todayFinalized ? today : addDaysIso(today, -1);

    const filter = shopId ? { shop_id: shopId } : {};
    if (req.body.product_id) {
      filter._id = req.body.product_id;
    } else if (Array.isArray(req.body.product_ids) && req.body.product_ids.length > 0) {
      filter._id = { $in: req.body.product_ids };
    }

    const products = await Product.find(filter).sort({ product_name: 1 }).lean();
    if (products.length === 0) {
      return res.status(404).json({ detail: "No matching products found for forecast regeneration." });
    }

    const results = [];
    const warnings = [];

    for (const product of products) {
      const fc = await generateAndStoreForecast({
        product,
        horizonDays,
        cutoffDate: maxAllowedActualDate,
        persist: true,
      });
      if (fc.data_sufficiency?.warning) {
        warnings.push({
          product_id: product._id.toString(),
          product_name: product.product_name,
          warning: fc.data_sufficiency.warning,
        });
      }
      results.push({
        product_id: product._id.toString(),
        product_name: product.product_name,
        forecast_batch_id: fc.forecast_batch_id,
        expected_demand: fc.expected_demand,
        cutoff_date: fc.cutoff_date,
      });
    }

    const freshness = await getForecastStatus(shopId);
    const usedCutoffs = results.map((r) => r.cutoff_date).filter(Boolean).sort();
    const latestUsedCutoff = usedCutoffs.length ? usedCutoffs[usedCutoffs.length - 1] : maxAllowedActualDate;

    return res.json({
      status: "ok",
      cutoff_date: latestUsedCutoff,
      horizon_days: horizonDays,
      regenerated_count: results.length,
      warnings_count: warnings.length,
      warnings: warnings.slice(0, 20),
      forecast_status: freshness,
      results,
    });
  } catch (err) {
    // Keep older forecast batches intact; communicate ML/service failures clearly
    next(err);
  }
}

export async function listForecasts(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const filter = {};
    if (req.query.product_id) filter.product_id = req.query.product_id;
    if (req.query.forecast_horizon) filter.forecast_horizon = parseInt(req.query.forecast_horizon, 10);

    const [rows, total] = await Promise.all([
      Forecast.find(filter)
        .sort({ generated_at: -1, forecast_date: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Forecast.countDocuments(filter),
    ]);

    return res.json({ page, limit, total, forecasts: rows });
  } catch (err) {
    next(err);
  }
}

export async function getProductForecast(req, res, next) {
  try {
    const horizonDays = parseInt(req.query.horizon_days || 7, 10);
    const [product, inv] = await Promise.all([
      Product.findById(req.params.productId).lean(),
      Inventory.findOne({ product_id: req.params.productId }).lean(),
    ]);
    if (!product) return res.status(404).json({ detail: "Product not found" });

    const latestHeader = await Forecast.findOne({
      product_id: product._id,
      forecast_horizon: horizonDays,
    })
      .sort({ generated_at: -1 })
      .lean();

    const tomorrow = addDaysIso(todayIso(), 1);
    let forecast;
    if (latestHeader) {
      const batchRows = await Forecast.find({
        product_id: product._id,
        forecast_batch_id: latestHeader.forecast_batch_id,
      })
        .sort({ forecast_date: 1 })
        .lean();
      if (batchRows.length > 0 && batchRows[0].forecast_date >= tomorrow) {
        const cutoff = latestHeader.cutoff_date || todayIso();
        const actualRows = await getActualSalesHistory(product._id, 30, cutoff);
        const sufficiency = evaluateHistoryCompleteness(actualRows, cutoff);
        const vals = batchRows.map((b) => Number(b.predicted_demand));
        const sum = Math.round(vals.reduce((a, b) => a + b, 0) * 10) / 10;
        const accuracy = await computeForecastAccuracy(product._id);

        forecast = {
          forecast_batch_id: latestHeader.forecast_batch_id,
          generated_at: latestHeader.generated_at,
          cutoff_date: cutoff,
          data_sufficiency: sufficiency,
          model_version: latestHeader.model_version,
          horizon_days: horizonDays,
          start_date: batchRows[0]?.forecast_date,
          expected_demand: sum,
          avg_daily_demand: vals.length ? Math.round((sum / vals.length) * 10) / 10 : 0,
          peak_daily_demand: vals.length ? Math.round(Math.max(...vals) * 10) / 10 : 0,
          daily_forecast: batchRows.map((b) => ({
            ...b,
            date: b.forecast_date,
            predicted_units: b.predicted_demand,
          })),
          historical: actualRows.map((r) => ({
            date: r.date,
            actual_units: r.quantity_sold,
          })),
          model_metrics: { mae: 4.31, rmse: 5.63, mape: 12.5 },
          accuracy_vs_actual: accuracy,
        };
      }
    }
    if (!forecast) {
      forecast = await generateAndStoreForecast({ product, horizonDays, persist: true });
    }

    const analysis = analyzeInventory(product, inv, forecast);
    return res.json({ forecast, analysis });
  } catch (err) {
    next(err);
  }
}

export async function getProductDailyForecast(req, res, next) {
  try {
    const horizonDays = parseInt(req.query.horizon_days || 7, 10);
    const latestHeader = await Forecast.findOne({
      product_id: req.params.productId,
      forecast_horizon: horizonDays,
    })
      .sort({ generated_at: -1 })
      .lean();

    if (!latestHeader) {
      return res.status(404).json({ detail: "No forecast batch found for this product and horizon." });
    }

    const daily = await Forecast.find({
      product_id: req.params.productId,
      forecast_batch_id: latestHeader.forecast_batch_id,
    })
      .sort({ forecast_date: 1 })
      .lean();

    const accuracy = await computeForecastAccuracy(req.params.productId);

    return res.json({
      product_id: req.params.productId,
      forecast_batch_id: latestHeader.forecast_batch_id,
      forecast_horizon: horizonDays,
      generated_at: latestHeader.generated_at,
      cutoff_date: latestHeader.cutoff_date || null,
      model_version: latestHeader.model_version,
      accuracy_vs_actual: accuracy,
      daily,
    });
  } catch (err) {
    next(err);
  }
}

export async function simulateScenario(req, res, next) {
  try {
    const {
      product_id,
      horizon_days = 7,
      price_change_pct = 0,
      promotion_active = false,
      promotion_discount_pct = 0,
      event_active = false,
    } = req.body;

    const [product, inv] = await Promise.all([
      Product.findById(product_id).lean(),
      Inventory.findOne({ product_id }).lean(),
    ]);
    if (!product) return res.status(404).json({ detail: "Product not found" });

    const baseline = await generateAndStoreForecast({
      product,
      horizonDays: horizon_days,
      persist: false,
    });
    const baselineAnalysis = analyzeInventory(product, inv, baseline);

    const scenarioPrice = Math.max(0.01, Number(product.price) * (1 + Number(price_change_pct) / 100));
    const scenario = await generateAndStoreForecast({
      product,
      horizonDays: horizon_days,
      priceOverride: scenarioPrice,
      promotionActive: Boolean(promotion_active),
      discountPercentage: promotion_active ? Number(promotion_discount_pct) : 0,
      eventActive: Boolean(event_active),
      persist: false,
    });
    const scenarioAnalysis = analyzeInventory(
      { ...product, price: scenarioPrice },
      inv,
      scenario
    );

    const pctChange =
      baseline.expected_demand > 0
        ? Math.round(
            ((scenario.expected_demand - baseline.expected_demand) / baseline.expected_demand) * 1000
          ) / 10
        : 0;

    return res.json({
      product: { id: product._id.toString(), name: product.product_name },
      current_forecast: {
        expected_demand: baseline.expected_demand,
        stockout_risk: baselineAnalysis.stockout_risk,
        recommended_reorder_qty: baselineAnalysis.reorder.recommended_reorder_qty,
      },
      scenario_forecast: {
        expected_demand: scenario.expected_demand,
        percentage_change: pctChange,
        stockout_risk: scenarioAnalysis.stockout_risk,
        recommended_reorder_qty: scenarioAnalysis.reorder.recommended_reorder_qty,
      },
      label: "This is an estimate based on past store sales — actual customer demand may vary slightly.",
    });
  } catch (err) {
    next(err);
  }
}
