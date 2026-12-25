/**
 * Forecast Accuracy Analysis Tool (backend/ai-service/tools/accuracyTools.js)
 *
 * Why this tool exists:
 * Evaluates how accurate past demand predictions were compared to actual
 * recorded sales ("How accurate are my forecasts?", "Which products have the
 * highest forecast error?", "Is the model overpredicting or underpredicting?").
 *
 * How it interacts with MongoDB:
 * Reads `Forecast` and `Sale` as completely separate collections (never mixing
 * predicted demand into `Sale`), matches overlapping `(product_id, date)` pairs,
 * and computes MAE, RMSE, and bias (predicted - actual).
 *
 * When the agent calls it:
 * LangChain calls `get_forecast_accuracy` whenever the user asks about model
 * error, MAE, RMSE, forecast-vs-actual performance, or over/under-prediction.
 */
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import Forecast from "../../models/Forecast.js";
import Sale from "../../models/Sale.js";
import Product from "../../models/Product.js";
import { addDaysIso, todayIso } from "../../utils/dateUtils.js";
import {
  findMatchingProducts,
  resolveShopId,
} from "../utils/productMatcher.js";

export const getForecastAccuracyTool = tool(
  async ({ shopId, productName, period, limit }) => {
    try {
      const resolvedShopId = await resolveShopId(shopId);
      const maxProducts = limit || 10;
      const today = todayIso();

      let dateCutoff = "2000-01-01";
      if (period === "last_7_days") dateCutoff = addDaysIso(today, -6);
      else if (period === "last_30_days") dateCutoff = addDaysIso(today, -29);

      let products = [];
      if (productName && productName.trim()) {
        const res = await findMatchingProducts({
          shopId: resolvedShopId,
          query: productName,
          limit: 5,
        });
        products = res.products;
        if (products.length === 0) {
          return JSON.stringify({
            found: 0,
            message: `No matching product found for "${productName}".`,
          });
        }
      } else {
        products = await Product.find(resolvedShopId ? { shop_id: resolvedShopId } : {})
          .select("_id product_name category")
          .lean();
      }

      const productIds = products.map((p) => p._id);
      const [forecasts, sales] = await Promise.all([
        Forecast.find({
          product_id: { $in: productIds },
          forecast_date: { $gte: dateCutoff, $lte: today },
        })
          .sort({ generated_at: -1 })
          .lean(),
        Sale.find({
          product_id: { $in: productIds },
          date: { $gte: dateCutoff, $lte: today },
        }).lean(),
      ]);

      const actualByKey = new Map(
        sales.map((s) => [`${s.product_id.toString()}|${s.date}`, Number(s.quantity_sold)])
      );
      const productNameById = new Map(products.map((p) => [p._id.toString(), p.product_name]));

      // Deduplicate by (product_id, forecast_date) using the latest forecast batch for that date
      const seenKeys = new Set();
      const perProductStats = new Map();
      let globalAbsErr = 0;
      let globalSqErr = 0;
      let globalBias = 0;
      let globalMatches = 0;

      for (const f of forecasts) {
        const pid = f.product_id.toString();
        const key = `${pid}|${f.forecast_date}`;
        if (seenKeys.has(key) || !actualByKey.has(key)) continue;
        seenKeys.add(key);

        const actual = actualByKey.get(key);
        const predicted = Number(f.predicted_demand);
        const signedErr = predicted - actual; // positive => overpredicting, negative => underpredicting
        const absErr = Math.abs(signedErr);

        globalAbsErr += absErr;
        globalSqErr += signedErr * signedErr;
        globalBias += signedErr;
        globalMatches += 1;

        const entry = perProductStats.get(pid) || {
          product_name: productNameById.get(pid) || f.product_name,
          matched_days: 0,
          sum_abs_err: 0,
          sum_sq_err: 0,
          sum_bias: 0,
          sample_comparisons: [],
        };
        entry.matched_days += 1;
        entry.sum_abs_err += absErr;
        entry.sum_sq_err += signedErr * signedErr;
        entry.sum_bias += signedErr;
        if (entry.sample_comparisons.length < 5) {
          entry.sample_comparisons.push({
            date: f.forecast_date,
            predicted,
            actual,
            diff: Math.round(signedErr * 10) / 10,
          });
        }
        perProductStats.set(pid, entry);
      }

      if (globalMatches === 0) {
        return JSON.stringify({
          period: period || "all",
          matched_observations: 0,
          message:
            "No overlapping past forecast-vs-actual pairs exist yet in MongoDB (stored forecasts are for upcoming future dates that do not have actual sales recorded yet). Once actual sales arrive for previously forecasted dates, MAE and RMSE will appear automatically.",
        });
      }

      const overallMae = Math.round((globalAbsErr / globalMatches) * 100) / 100;
      const overallRmse = Math.round(Math.sqrt(globalSqErr / globalMatches) * 100) / 100;
      const overallBias = Math.round((globalBias / globalMatches) * 100) / 100;

      const productAccuracy = Array.from(perProductStats.values())
        .map((p) => {
          const mae = Math.round((p.sum_abs_err / p.matched_days) * 100) / 100;
          const rmse = Math.round(Math.sqrt(p.sum_sq_err / p.matched_days) * 100) / 100;
          const bias = Math.round((p.sum_bias / p.matched_days) * 100) / 100;
          return {
            product_name: p.product_name,
            matched_days: p.matched_days,
            mae,
            rmse,
            mean_bias: bias,
            tendency: bias > 0.5 ? "overpredicting" : bias < -0.5 ? "underpredicting" : "balanced",
            sample_comparisons: p.sample_comparisons,
          };
        })
        .sort((a, b) => b.mae - a.mae);

      return JSON.stringify({
        period: period || "all",
        matched_observations: globalMatches,
        overall_metrics: {
          mae: overallMae,
          rmse: overallRmse,
          mean_bias: overallBias,
          tendency: overallBias > 0.5 ? "overpredicting" : overallBias < -0.5 ? "underpredicting" : "balanced",
        },
        highest_error_products: productAccuracy.slice(0, maxProducts),
      });
    } catch (error) {
      console.error("[get_forecast_accuracy] error:", error);
      return JSON.stringify({ error: "Unable to calculate forecast accuracy right now." });
    }
  },
  {
    name: "get_forecast_accuracy",
    description:
      "Compare stored Forecast predictions against actual recorded Sale records (never mixing them) to compute MAE, RMSE, overprediction/underprediction bias, and highest-error products.",
    schema: z.object({
      productName: z.string().optional().describe("Optional product name to evaluate accuracy for"),
      period: z
        .enum(["last_7_days", "last_30_days", "all"])
        .optional()
        .describe("Evaluation time window (default all)"),
      limit: z.number().optional().describe("Max highest-error products to return (default 10)"),
    }),
  }
);

export default getForecastAccuracyTool;
