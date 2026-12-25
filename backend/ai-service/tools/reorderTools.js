/**
 * Reorder Recommendations Tool (backend/ai-service/tools/reorderTools.js)
 *
 * Why this tool exists:
 * Answers questions like "Which products should I reorder?", "Why should I reorder
 * milk?", "How many units of rice should I purchase?", and "Which products have the
 * highest stockout risk?".
 *
 * How it interacts with backend services:
 * Reuses `analyzeInventory` from `backend/services/inventoryService.js` and
 * `getOrGenerateLatestForecast` plus `PurchaseOrder` from MongoDB so it NEVER
 * invents reorder quantities—every number comes from the exact backend engine.
 *
 * When the agent calls it:
 * LangChain calls `get_reorder_recommendations` whenever the user asks what to
 * reorder, why replenishment is needed, stockout/overstock risks, or pending POs.
 */
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import Product from "../../models/Product.js";
import Inventory from "../../models/Inventory.js";
import PurchaseOrder from "../../models/PurchaseOrder.js";
import { analyzeInventory } from "../../services/inventoryService.js";
import { getOrGenerateLatestForecast } from "../../controllers/inventoryController.js";
import {
  findMatchingProducts,
  findMultipleProducts,
  resolveShopId,
} from "../utils/productMatcher.js";

export const getReorderRecommendationsTool = tool(
  async ({ shopId, productNames, filter, limit }) => {
    try {
      const resolvedShopId = await resolveShopId(shopId);
      const maxItems = Math.min(limit || 10, 20);

      let products = [];
      if (productNames && productNames.length > 0) {
        products =
          productNames.length === 1
            ? (await findMatchingProducts({ shopId: resolvedShopId, query: productNames[0], limit: 10 })).products
            : (await findMultipleProducts({ shopId: resolvedShopId, queries: productNames })).products;

        if (products.length === 0) {
          return JSON.stringify({
            found: 0,
            message: `No products matched: ${productNames.join(", ")}.`,
          });
        }
      } else {
        products = await Product.find(resolvedShopId ? { shop_id: resolvedShopId } : {})
          .sort({ product_name: 1 })
          .lean();
      }

      const [invDocs, openPOs] = await Promise.all([
        Inventory.find({ product_id: { $in: products.map((p) => p._id) } }).lean(),
        PurchaseOrder.find({
          product_id: { $in: products.map((p) => p._id) },
          status: "ordered",
        }).lean(),
      ]);
      const invByPid = new Map(invDocs.map((i) => [i.product_id.toString(), i]));
      const poByPid = new Map();
      for (const po of openPOs) {
        const pid = po.product_id.toString();
        if (!poByPid.has(pid)) poByPid.set(pid, []);
        poByPid.get(pid).push({
          order_quantity: po.order_quantity,
          expected_delivery_date: po.expected_delivery_date,
        });
      }

      let rows = [];
      for (const p of products) {
        const pid = p._id.toString();
        const inv = invByPid.get(pid);
        const fc = await getOrGenerateLatestForecast(p, 7);
        const analysis = analyzeInventory(p, inv, fc);

        rows.push({
          product_name: p.product_name,
          category: p.category,
          current_stock: analysis.current_stock,
          reserved_stock: analysis.reserved_stock,
          incoming_stock: analysis.incoming_stock,
          effective_incoming_stock: analysis.effective_incoming_stock,
          available_stock: analysis.available_stock,
          supplier_lead_time_days: analysis.supplier_lead_time,
          lead_time_demand: analysis.lead_time_demand,
          safety_stock: analysis.safety_stock,
          reorder_point: analysis.reorder_point,
          expected_demand_7d: analysis.expected_demand,
          days_of_cover: analysis.days_of_cover,
          minimum_order_quantity: analysis.minimum_order_quantity,
          expiry_date: analysis.expiry_date,
          stockout_risk: analysis.stockout_risk,
          overstock_risk: analysis.overstock_risk,
          recommended_reorder_qty: analysis.reorder.recommended_reorder_qty,
          potential_lost_revenue: analysis.lost_sales.potential_lost_revenue,
          potential_excess_cost: analysis.excess_cost.potential_excess_cost,
          reason: analysis.reorder.reason,
          pending_purchase_orders: poByPid.get(pid) || [],
        });
      }

      const activeFilter = filter || (productNames?.length ? "all" : "needing_reorder");
      const riskRank = { HIGH: 0, MEDIUM: 1, LOW: 2 };

      if (activeFilter === "needing_reorder" || activeFilter === "urgent") {
        rows = rows
          .filter((r) => r.recommended_reorder_qty > 0)
          .sort(
            (a, b) =>
              (riskRank[a.stockout_risk] ?? 2) - (riskRank[b.stockout_risk] ?? 2) ||
              b.recommended_reorder_qty - a.recommended_reorder_qty
          );
      } else if (activeFilter === "highest_stockout_risk") {
        rows = rows
          .filter((r) => r.stockout_risk === "HIGH" || r.stockout_risk === "MEDIUM")
          .sort(
            (a, b) =>
              (riskRank[a.stockout_risk] ?? 2) - (riskRank[b.stockout_risk] ?? 2) ||
              b.potential_lost_revenue - a.potential_lost_revenue
          );
      } else if (activeFilter === "overstocked") {
        rows = rows
          .filter((r) => r.overstock_risk === "HIGH" || r.overstock_risk === "MEDIUM")
          .sort((a, b) => b.potential_excess_cost - a.potential_excess_cost);
      }

      return JSON.stringify({
        filter_applied: activeFilter,
        total_matching: rows.length,
        recommendations: rows.slice(0, maxItems),
      });
    } catch (error) {
      console.error("[get_reorder_recommendations] error:", error);
      return JSON.stringify({ error: "Unable to calculate reorder recommendations right now." });
    }
  },
  {
    name: "get_reorder_recommendations",
    description:
      "Retrieve backend-calculated reorder recommendations, stockout/overstock risks, lead-time demand, safety stock, and replenishment explanations for specific products or across the store.",
    schema: z.object({
      productNames: z
        .array(z.string())
        .optional()
        .describe("Optional product name(s) to check reorder quantities for"),
      filter: z
        .enum(["needing_reorder", "urgent", "highest_stockout_risk", "overstocked", "all"])
        .optional()
        .describe("Filter recommendations (default needing_reorder store-wide, or all for specific products)"),
      limit: z.number().optional().describe("Max recommendations to return (default 20)"),
    }),
  }
);

export default getReorderRecommendationsTool;
