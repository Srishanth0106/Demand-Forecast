/**
 * Demand Forecasting Tool (backend/ai-service/tools/forecastTools.js)
 *
 * Why this tool exists:
 * Answers questions about future demand ("What is the expected demand for rice
 * next week?", "Forecast milk demand for the next 30 days", "Which products will
 * have high demand tomorrow?", and why demand may increase or decrease).
 *
 * How it interacts with backend services:
 * Reuses `getOrGenerateLatestForecast` and `generateAndStoreForecast`, which
 * call the existing Python FastAPI ML service (`lgbm.pkl`) using actual sales
 * from MongoDB and store predictions in `Forecast` (never in `Sale`).
 *
 * When the agent calls it:
 * LangChain invokes `get_demand_forecast` whenever the user asks about future
 * demand, 1/7/14/30-day forecasts, tomorrow's demand, or drivers like weekends/festivals.
 */
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import Product from "../../models/Product.js";
import { getOrGenerateLatestForecast } from "../../controllers/inventoryController.js";
import { generateAndStoreForecast } from "../../services/forecastService.js";
import {
  findMatchingProducts,
  findMultipleProducts,
  resolveShopId,
} from "../utils/productMatcher.js";

function summarizeDrivers(dailyForecast) {
  const weekendDays = dailyForecast.filter((d) => d.is_weekend === 1);
  const weekdayDays = dailyForecast.filter((d) => d.is_weekend === 0);
  const festivalDays = dailyForecast.filter((d) => d.is_festival === 1);

  const avg = (arr) =>
    arr.length
      ? Math.round((arr.reduce((s, x) => s + Number(x.predicted_demand ?? x.predicted_units ?? 0), 0) / arr.length) * 10) / 10
      : null;

  return {
    weekend_avg_daily: avg(weekendDays),
    weekday_avg_daily: avg(weekdayDays),
    festival_days: festivalDays.map((d) => ({
      date: d.date,
      festival_name: d.festival_name || "Festival",
      predicted_demand: d.predicted_demand ?? d.predicted_units,
    })),
  };
}

export const getDemandForecastTool = tool(
  async ({ shopId, productNames, horizonDays, startDate, endDate, mode, limit }) => {
    try {
      const resolvedShopId = await resolveShopId(shopId);
      const horizon = [1, 7, 14, 30].includes(horizonDays) ? horizonDays : 7;
      const maxItems = limit || 10;

      // 1. Specific product(s) forecast or comparison
      if (productNames && productNames.length > 0) {
        const matched =
          productNames.length === 1
            ? (await findMatchingProducts({ shopId: resolvedShopId, query: productNames[0], limit: 5 })).products
            : (await findMultipleProducts({ shopId: resolvedShopId, queries: productNames })).products;

        if (matched.length === 0) {
          return JSON.stringify({
            found: 0,
            message: `No matching products found for: ${productNames.join(", ")}.`,
          });
        }

        const results = [];
        // Cap live ML calls to at most 5 matched products to keep responses fast
        for (const p of matched.slice(0, 5)) {
          const fc =
            horizon === 7
              ? await getOrGenerateLatestForecast(p, 7)
              : await generateAndStoreForecast({ product: p, horizonDays: horizon, persist: true });

          let daily = fc.daily_forecast || [];
          if (startDate || endDate) {
            daily = daily.filter(
              (d) => (!startDate || d.date >= startDate) && (!endDate || d.date <= endDate)
            );
          }

          const filteredSum =
            Math.round(
              daily.reduce((s, d) => s + Number(d.predicted_demand ?? d.predicted_units ?? 0), 0) * 10
            ) / 10;

          results.push({
            product_name: p.product_name,
            category: p.category,
            horizon_days: horizon,
            forecast_start_date: fc.start_date,
            cutoff_actual_sales_date: fc.cutoff_date || null,
            expected_demand: startDate || endDate ? filteredSum : fc.expected_demand,
            avg_daily_demand: fc.avg_daily_demand,
            peak_daily_demand: fc.peak_daily_demand,
            drivers: summarizeDrivers(daily),
            data_sufficiency_warning: fc.data_sufficiency?.warning || null,
            // Include daily rows up to 14 days; for 30d include first 7 days + drivers to stay token-efficient
            daily_predictions: daily.slice(0, 14).map((d) => ({
              date: d.date,
              predicted_demand: d.predicted_demand ?? d.predicted_units,
              is_weekend: d.is_weekend,
              festival_name: d.festival_name || "",
            })),
          });
        }

        return JSON.stringify({
          horizon_days: horizon,
          matched_count: matched.length,
          forecasts: results,
        });
      }

      // 2. Store-wide top predicted demand (e.g., "Which products will have high demand tomorrow / next week?")
      const products = await Product.find(resolvedShopId ? { shop_id: resolvedShopId } : {})
        .sort({ product_name: 1 })
        .lean();

      const items = [];
      for (const p of products) {
        // Use stored 7-day forecast batches for store-wide ranking to stay fast, then slice tomorrow if horizon === 1
        const fc = await getOrGenerateLatestForecast(p, 7);
        const daily = fc.daily_forecast || [];
        let targetDemand = fc.expected_demand;

        if (horizon === 1 && daily.length > 0) {
          targetDemand = Number(daily[0].predicted_demand ?? daily[0].predicted_units ?? 0);
        } else if (startDate || endDate) {
          const subset = daily.filter(
            (d) => (!startDate || d.date >= startDate) && (!endDate || d.date <= endDate)
          );
          targetDemand =
            Math.round(
              subset.reduce((s, d) => s + Number(d.predicted_demand ?? d.predicted_units ?? 0), 0) * 10
            ) / 10;
        }

        items.push({
          product_name: p.product_name,
          category: p.category,
          expected_demand: targetDemand,
          avg_daily_demand: fc.avg_daily_demand,
          peak_daily_demand: fc.peak_daily_demand,
          forecast_start_date: fc.start_date,
          first_day_festival: daily[0]?.festival_name || "",
          first_day_is_weekend: daily[0]?.is_weekend ?? 0,
        });
      }

      items.sort((a, b) => b.expected_demand - a.expected_demand);

      return JSON.stringify({
        mode: mode || "top_demand",
        horizon_days: horizon,
        total_products_analyzed: items.length,
        top_products: items.slice(0, maxItems),
      });
    } catch (error) {
      console.error("[get_demand_forecast] error:", error);
      return JSON.stringify({ error: "Unable to retrieve or generate demand forecasts right now." });
    }
  },
  {
    name: "get_demand_forecast",
    description:
      "Retrieve or generate ML demand forecasts (using existing LightGBM model) for 1, 7, 14, or 30 days, for one/multiple products or store-wide top demand, including weekend and festival drivers.",
    schema: z.object({
      productNames: z
        .array(z.string())
        .optional()
        .describe("Product name(s) to forecast or compare, e.g. ['rice'] or ['milk', 'curd']"),
      horizonDays: z
        .number()
        .optional()
        .describe("Forecast horizon in days: 1 (tomorrow), 7 (next week), 14, or 30 (next month)"),
      startDate: z.string().optional().describe("Optional filter start date YYYY-MM-DD"),
      endDate: z.string().optional().describe("Optional filter end date YYYY-MM-DD"),
      mode: z.enum(["product", "top_demand", "compare"]).optional(),
      limit: z.number().optional().describe("Max products for store-wide ranking (default 10)"),
    }),
  }
);

export default getDemandForecastTool;
