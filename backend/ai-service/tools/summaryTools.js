/**
 * General Store Summary Tool (backend/ai-service/tools/summaryTools.js)
 *
 * Why this tool exists:
 * Answers broad executive questions ("Give me today's store summary", "What are
 * the major inventory problems?", "Which products need attention?", "What actions
 * should I take today?") in a single consolidated call instead of forcing the
 * agent to loop over 5 separate tools for an overview.
 *
 * How it interacts with backend services:
 * Combines `Product`, `Inventory`, `Sale`, `PurchaseOrder`, `analyzeInventory`,
 * `getOrGenerateLatestForecast`, `getSalesStatusSummary`, and `getForecastStatus`.
 *
 * When the agent calls it:
 * LangChain calls `get_store_summary` whenever the user asks for an overall
 * store report, daily priorities, major problems, or combined sales + forecast summary.
 */
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import Product from "../../models/Product.js";
import Inventory from "../../models/Inventory.js";
import Sale from "../../models/Sale.js";
import Forecast from "../../models/Forecast.js";
import PurchaseOrder from "../../models/PurchaseOrder.js";
import CalendarPromotion from "../../models/CalendarPromotion.js";
import { analyzeInventory } from "../../services/inventoryService.js";
import { getOrGenerateLatestForecast } from "../../controllers/inventoryController.js";
import { getSalesStatusSummary } from "../../services/salesStatusService.js";
import { getForecastStatus } from "../../services/forecastService.js";
import { addDaysIso, diffDaysIso, todayIso } from "../../utils/dateUtils.js";
import { resolveShopId } from "../utils/productMatcher.js";

/**
 * Helper to summarize today's actual sales, today's forecasted demand,
 * and calendar context (weekend/festival) from MongoDB.
 */
async function buildTodayMetrics(productIds, productById, today) {
  const [todaySales, todayForecastRows, todayCal] = await Promise.all([
    Sale.find({ product_id: { $in: productIds }, date: today }).lean(),
    Forecast.find({ product_id: { $in: productIds }, forecast_date: today })
      .sort({ generated_at: -1 })
      .lean(),
    CalendarPromotion.findOne({ date: today }).lean(),
  ]);

  let todayUnits = 0;
  let todayRevenue = 0;
  let todayProfit = 0;
  const soldItems = [];

  for (const s of todaySales) {
    const qty = Number(s.quantity_sold || 0);
    const rev = Number(s.revenue || 0);
    const prod = productById.get(s.product_id.toString());
    const cost = qty * Number(prod?.cost_price ?? (prod?.price || 0) * 0.74);
    todayUnits += qty;
    todayRevenue += rev;
    todayProfit += rev - cost;
    if (qty > 0) {
      soldItems.push({
        product_name: prod?.product_name || s.product_name,
        units_sold: Math.round(qty * 10) / 10,
        revenue: Math.round(rev * 100) / 100,
      });
    }
  }
  soldItems.sort((a, b) => b.units_sold - a.units_sold);

  // Deduplicate latest forecast row per product for today
  const latestTodayFcByPid = new Map();
  for (const row of todayForecastRows) {
    const pid = row.product_id.toString();
    if (!latestTodayFcByPid.has(pid)) {
      latestTodayFcByPid.set(pid, row);
    }
  }

  let todayForecastDemand = 0;
  const expectedItems = [];
  for (const [pid, fc] of latestTodayFcByPid.entries()) {
    const demand = Number(fc.predicted_demand || 0);
    todayForecastDemand += demand;
    const prod = productById.get(pid);
    expectedItems.push({
      product_name: prod?.product_name || fc.product_name,
      expected_demand_today: Math.round(demand * 10) / 10,
    });
  }
  expectedItems.sort((a, b) => b.expected_demand_today - a.expected_demand_today);

  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0=Sun, 6=Sat
  const isWeekend = dow === 0 || dow === 6;

  return {
    date: today,
    is_weekend: isWeekend,
    festival_name: todayCal?.is_festival ? todayCal.festival_name || "Festival" : "",
    sales_today: {
      products_recorded: todaySales.length,
      products_pending_entry: Math.max(0, productIds.length - todaySales.length),
      units_sold: Math.round(todayUnits * 10) / 10,
      revenue: Math.round(todayRevenue * 100) / 100,
      profit: Math.round(todayProfit * 100) / 100,
      top_items_sold_today: soldItems.slice(0, 8),
    },
    today_forecast_outlook: {
      products_with_today_forecast: latestTodayFcByPid.size,
      total_expected_demand_units: Math.round(todayForecastDemand * 10) / 10,
      top_expected_items_today: expectedItems.slice(0, 8),
    },
  };
}

export const getTodayDataTool = tool(
  async () => {
    try {
      const resolvedShopId = await resolveShopId();
      const today = todayIso();
      const productFilter = resolvedShopId ? { shop_id: resolvedShopId } : {};

      const products = await Product.find(productFilter).sort({ product_name: 1 }).lean();
      const productById = new Map(products.map((p) => [p._id.toString(), p]));
      const productIds = products.map((p) => p._id);

      const [todayMetrics, invDocs, openPOs, salesStatus, forecastStatus] = await Promise.all([
        buildTodayMetrics(productIds, productById, today),
        Inventory.find({ product_id: { $in: productIds } }).lean(),
        PurchaseOrder.find({ product_id: { $in: productIds }, status: "ordered" }).lean(),
        getSalesStatusSummary(resolvedShopId),
        getForecastStatus(resolvedShopId),
      ]);

      const invByPid = new Map(invDocs.map((i) => [i.product_id.toString(), i]));
      const lowStockToday = [];
      const expiringSoon = [];
      const deliveriesDueToday = [];

      for (const p of products) {
        const inv = invByPid.get(p._id.toString());
        if (!inv) continue;
        const available = Number(inv.current_stock ?? 0) - Number(inv.reserved_stock ?? 0);
        const safety = Number(inv.safety_stock ?? 0);
        if (available <= safety || Number(inv.current_stock ?? 0) <= 10) {
          lowStockToday.push({
            product_name: p.product_name,
            current_stock: inv.current_stock,
            available_stock: available,
            safety_stock: safety,
          });
        }
        if (inv.incoming_stock > 0 && inv.incoming_delivery_date && inv.incoming_delivery_date <= today) {
          deliveriesDueToday.push({
            product_name: p.product_name,
            incoming_stock: inv.incoming_stock,
            expected_date: inv.incoming_delivery_date,
          });
        }
        if (inv.expiry_date) {
          const daysLeft = diffDaysIso(today, inv.expiry_date);
          if (daysLeft <= 3) {
            expiringSoon.push({
              product_name: p.product_name,
              expiry_date: inv.expiry_date,
              days_left: daysLeft,
              current_stock: inv.current_stock,
            });
          }
        }
      }

      lowStockToday.sort((a, b) => a.available_stock - b.available_stock);

      return JSON.stringify({
        ...todayMetrics,
        deliveries_due_today: deliveriesDueToday.slice(0, 8),
        open_purchase_orders_count: openPOs.length,
        low_stock_items_count: lowStockToday.length,
        low_stock_items: lowStockToday.slice(0, 8),
        expiring_within_3_days: expiringSoon.slice(0, 8),
        data_freshness: {
          latest_actual_sales_date: salesStatus.latest_actual_sales_date,
          missing_sales_dates: salesStatus.missing_dates.map((m) => m.date),
          forecast_needs_update: forecastStatus.needs_update,
        },
      });
    } catch (error) {
      console.error("[get_today_data] error:", error);
      return JSON.stringify({ error: "Unable to load today's store data right now." });
    }
  },
  {
    name: "get_today_data",
    description:
      "Retrieve today's live store snapshot: today's recorded sales, revenue, profit, items sold today, today's forecasted demand, festival/weekend status, deliveries due today, low-stock items, and missing sales dates.",
    schema: z.object({}),
  }
);

export const getStoreSummaryTool = tool(
  async () => {
    try {
      const resolvedShopId = await resolveShopId();
      const today = todayIso();
      const productFilter = resolvedShopId ? { shop_id: resolvedShopId } : {};

      const products = await Product.find(productFilter).sort({ product_name: 1 }).lean();
      const productById = new Map(products.map((p) => [p._id.toString(), p]));
      const productIds = products.map((p) => p._id);

      const [todayMetrics, invDocs, sales30Agg, openPOs, salesStatus, forecastStatus] = await Promise.all([
        buildTodayMetrics(productIds, productById, today),
        Inventory.find({ product_id: { $in: productIds } }).lean(),
        Sale.aggregate([
          {
            $match: {
              product_id: { $in: productIds },
              date: { $gte: addDaysIso(today, -29), $lte: today },
            },
          },
          {
            $group: {
              _id: null,
              units_sold_30d: { $sum: "$quantity_sold" },
              revenue_30d: { $sum: "$revenue" },
            },
          },
        ]),
        PurchaseOrder.find({ product_id: { $in: productIds }, status: "ordered" }).lean(),
        getSalesStatusSummary(resolvedShopId),
        getForecastStatus(resolvedShopId),
      ]);

      const invByPid = new Map(invDocs.map((i) => [i.product_id.toString(), i]));

      let totalOnHand = 0;
      let totalExpectedDemand7d = 0;
      const highStockout = [];
      const mediumStockout = [];
      const overstocked = [];
      const urgentReorders = [];
      const expiringSoon = [];

      for (const p of products) {
        const inv = invByPid.get(p._id.toString());
        totalOnHand += Number(inv?.current_stock ?? 0);

        const fc = await getOrGenerateLatestForecast(p, 7);
        const analysis = analyzeInventory(p, inv, fc);
        totalExpectedDemand7d += Number(fc.expected_demand || 0);

        if (analysis.stockout_risk === "HIGH") {
          highStockout.push({
            product_name: p.product_name,
            available_stock: analysis.available_stock,
            demand_7d: analysis.expected_demand,
            reorder_qty: analysis.reorder.recommended_reorder_qty,
          });
        } else if (analysis.stockout_risk === "MEDIUM") {
          mediumStockout.push(p.product_name);
        }

        if (analysis.overstock_risk === "HIGH" || analysis.overstock_risk === "MEDIUM") {
          overstocked.push({
            product_name: p.product_name,
            available_stock: analysis.available_stock,
            demand_7d: analysis.expected_demand,
            excess_cost: analysis.excess_cost.potential_excess_cost,
          });
        }

        if (analysis.reorder.recommended_reorder_qty > 0) {
          urgentReorders.push({
            product_name: p.product_name,
            reorder_qty: analysis.reorder.recommended_reorder_qty,
            stockout_risk: analysis.stockout_risk,
          });
        }

        if (inv?.expiry_date) {
          const daysLeft = diffDaysIso(today, inv.expiry_date);
          if (daysLeft <= 7) {
            expiringSoon.push({
              product_name: p.product_name,
              expiry_date: inv.expiry_date,
              days_left: daysLeft,
              current_stock: inv.current_stock,
            });
          }
        }
      }

      overstocked.sort((a, b) => b.excess_cost - a.excess_cost);
      urgentReorders.sort((a, b) => b.reorder_qty - a.reorder_qty);

      return JSON.stringify({
        date: today,
        is_weekend: todayMetrics.is_weekend,
        festival_name: todayMetrics.festival_name,
        catalog: {
          total_products: products.length,
          total_on_hand_units: Math.round(totalOnHand),
        },
        sales_today: todayMetrics.sales_today,
        today_forecast_outlook: todayMetrics.today_forecast_outlook,
        sales_last_30_days: {
          units_sold: Math.round(sales30Agg[0]?.units_sold_30d || 0),
          revenue: Math.round((sales30Agg[0]?.revenue_30d || 0) * 100) / 100,
        },
        data_freshness: {
          latest_actual_sales_date: salesStatus.latest_actual_sales_date,
          latest_completed_sales_date: salesStatus.latest_completed_sales_date,
          missing_sales_dates: salesStatus.missing_dates.map((m) => m.date),
          forecast_needs_update: forecastStatus.needs_update,
          last_forecast_generated_at: forecastStatus.last_forecast_generated_at,
        },
        forecast_outlook_7d: {
          total_expected_demand_units: Math.round(totalExpectedDemand7d * 10) / 10,
        },
        risks_and_actions: {
          high_stockout_count: highStockout.length,
          medium_stockout_count: mediumStockout.length,
          overstocked_count: overstocked.length,
          products_needing_reorder_count: urgentReorders.length,
          expiring_within_7d_count: expiringSoon.length,
          open_purchase_orders_count: openPOs.length,
          top_high_stockout_items: highStockout.slice(0, 8),
          top_reorder_actions: urgentReorders.slice(0, 8),
          top_overstocked_items: overstocked.slice(0, 6),
          expiring_soon_items: expiringSoon.slice(0, 6),
        },
      });
    } catch (error) {
      console.error("[get_store_summary] error:", error);
      return JSON.stringify({ error: "Unable to build store summary right now." });
    }
  },
  {
    name: "get_store_summary",
    description:
      "Retrieve a comprehensive store briefing combining today's live sales & forecast, catalog size, 30-day sales, missing sales dates, forecast freshness, 7-day demand outlook, stockout/overstock counts, expiring items, and top recommended actions.",
    schema: z.object({}),
  }
);

export default getStoreSummaryTool;
