/**
 * What-If Scenario Analysis Tool (backend/ai-service/tools/whatIfTools.js)
 *
 * Why this tool exists:
 * Lets the supermarket manager test hypothetical business scenarios in natural
 * language ("What happens if demand increases by 20%?", "What if supplier delivery
 * takes 5 days instead of 3?", "What if I receive 50 additional units of milk?",
 * "How will a promotion affect inventory requirements?").
 *
 * How it interacts with backend services:
 * Uses `generateAndStoreForecast(..., persist: false)` (Python ML model) and
 * `analyzeInventory` from `backend/services/inventoryService.js`. Nothing is
 * saved to MongoDB, and output is explicitly labeled as a hypothetical scenario.
 *
 * When the agent calls it:
 * LangChain calls `run_what_if_analysis` whenever the user asks a "what if",
 * hypothetical demand/lead-time/stock change, or promotion scenario question.
 */
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import Inventory from "../../models/Inventory.js";
import { analyzeInventory } from "../../services/inventoryService.js";
import { generateAndStoreForecast } from "../../services/forecastService.js";
import { getOrGenerateLatestForecast } from "../../controllers/inventoryController.js";
import { findMatchingProducts, resolveShopId } from "../utils/productMatcher.js";

export const runWhatIfAnalysisTool = tool(
  async ({
    shopId,
    productName,
    horizonDays,
    demandChangePct,
    leadTimeDaysOverride,
    additionalStock,
    priceChangePct,
    promotionActive,
    discountPct,
    eventActive,
  }) => {
    try {
      const resolvedShopId = await resolveShopId(shopId);
      const horizon = [1, 7, 14, 30].includes(horizonDays) ? horizonDays : 7;

      const match = await findMatchingProducts({
        shopId: resolvedShopId,
        query: productName,
        limit: 5,
      });

      if (match.products.length === 0) {
        return JSON.stringify({
          found: 0,
          message: `No product matched "${productName}".`,
        });
      }

      if (match.isAmbiguous) {
        return JSON.stringify({
          is_ambiguous: true,
          message: `Multiple products matched "${productName}". Please clarify which one you want to simulate.`,
          matching_products: match.products.map((p) => p.product_name),
        });
      }

      const product = match.products[0];
      const inv = await Inventory.findOne({ product_id: product._id }).lean();

      // 1. Baseline using real stored database state
      const baselineForecast =
        horizon === 7
          ? await getOrGenerateLatestForecast(product, 7)
          : await generateAndStoreForecast({ product, horizonDays: horizon, persist: false });
      const baselineAnalysis = analyzeInventory(product, inv, baselineForecast);

      // 2. Build hypothetical forecast (either ML promo/price/event re-run or demand % scaling)
      const hasMlDriverChange =
        priceChangePct !== undefined ||
        promotionActive !== undefined ||
        discountPct !== undefined ||
        eventActive !== undefined;

      let scenarioForecast = baselineForecast;
      let effectivePrice = product.price;

      if (hasMlDriverChange) {
        effectivePrice = Math.max(
          0.01,
          Number(product.price) * (1 + Number(priceChangePct || 0) / 100)
        );
        scenarioForecast = await generateAndStoreForecast({
          product,
          horizonDays: horizon,
          priceOverride: effectivePrice,
          promotionActive: promotionActive ?? false,
          discountPercentage: promotionActive ? Number(discountPct ?? 10) : 0,
          eventActive: eventActive ?? false,
          persist: false,
        });
      }

      if (demandChangePct !== undefined && Number(demandChangePct) !== 0) {
        const factor = Math.max(0, 1 + Number(demandChangePct) / 100);
        const scaledDaily = (scenarioForecast.daily_forecast || []).map((d) => ({
          ...d,
          predicted_demand: Math.round(Number(d.predicted_demand ?? d.predicted_units ?? 0) * factor * 10) / 10,
        }));
        const expected =
          Math.round(scaledDaily.reduce((s, d) => s + d.predicted_demand, 0) * 10) / 10;
        scenarioForecast = {
          ...scenarioForecast,
          daily_forecast: scaledDaily,
          expected_demand: expected,
          avg_daily_demand: scaledDaily.length
            ? Math.round((expected / scaledDaily.length) * 10) / 10
            : 0,
        };
      }

      // 3. Apply hypothetical inventory overrides (lead time or extra stock received)
      const scenarioInv = {
        ...(inv || {}),
        current_stock: Math.max(0, Number(inv?.current_stock ?? 0) + Number(additionalStock || 0)),
        supplier_lead_time:
          leadTimeDaysOverride !== undefined
            ? Math.max(0, Number(leadTimeDaysOverride))
            : Number(inv?.supplier_lead_time ?? 3),
      };

      const scenarioAnalysis = analyzeInventory(
        { ...product, price: effectivePrice },
        scenarioInv,
        scenarioForecast
      );

      return JSON.stringify({
        scenario_type: "HYPOTHETICAL_SIMULATION (not saved to database)",
        product_name: product.product_name,
        horizon_days: horizon,
        assumptions_applied: {
          demand_change_pct: demandChangePct ?? 0,
          lead_time_days: scenarioInv.supplier_lead_time,
          additional_stock_received: additionalStock ?? 0,
          price_change_pct: priceChangePct ?? 0,
          promotion_active: Boolean(promotionActive),
          discount_pct: promotionActive ? Number(discountPct ?? 10) : 0,
          event_active: Boolean(eventActive),
        },
        baseline: {
          expected_demand: baselineForecast.expected_demand,
          available_stock: baselineAnalysis.available_stock,
          lead_time_days: baselineAnalysis.supplier_lead_time,
          lead_time_demand: baselineAnalysis.lead_time_demand,
          reorder_point: baselineAnalysis.reorder_point,
          recommended_reorder_qty: baselineAnalysis.reorder.recommended_reorder_qty,
          stockout_risk: baselineAnalysis.stockout_risk,
          overstock_risk: baselineAnalysis.overstock_risk,
        },
        hypothetical_result: {
          expected_demand: scenarioForecast.expected_demand,
          available_stock: scenarioAnalysis.available_stock,
          lead_time_days: scenarioAnalysis.supplier_lead_time,
          lead_time_demand: scenarioAnalysis.lead_time_demand,
          reorder_point: scenarioAnalysis.reorder_point,
          recommended_reorder_qty: scenarioAnalysis.reorder.recommended_reorder_qty,
          stockout_risk: scenarioAnalysis.stockout_risk,
          overstock_risk: scenarioAnalysis.overstock_risk,
          reason: scenarioAnalysis.reorder.reason,
        },
      });
    } catch (error) {
      console.error("[run_what_if_analysis] error:", error);
      return JSON.stringify({ error: "Unable to run what-if scenario analysis right now." });
    }
  },
  {
    name: "run_what_if_analysis",
    description:
      "Simulate hypothetical business scenarios for a product without modifying MongoDB: demand % increase/decrease, supplier lead time changes, receiving extra stock, price changes, promotions, or events.",
    schema: z.object({
      productName: z.string().describe("Target product name or keyword, e.g. 'milk'"),
      horizonDays: z.number().optional().describe("Forecast horizon: 1, 7, 14, or 30 (default 7)"),
      demandChangePct: z.number().optional().describe("Hypothetical % change in demand, e.g. 20 for +20%"),
      leadTimeDaysOverride: z.number().optional().describe("Hypothetical supplier lead time in days"),
      additionalStock: z.number().optional().describe("Hypothetical extra stock units received"),
      priceChangePct: z.number().optional().describe("Hypothetical price % change, e.g. -10"),
      promotionActive: z.boolean().optional().describe("Whether a hypothetical promotion is active"),
      discountPct: z.number().optional().describe("Promotion discount percentage"),
      eventActive: z.boolean().optional().describe("Whether a festival/event boost is simulated"),
    }),
  }
);

export default runWhatIfAnalysisTool;
