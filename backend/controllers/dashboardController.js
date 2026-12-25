import Product from "../models/Product.js";
import Inventory from "../models/Inventory.js";
import Sale from "../models/Sale.js";
import Shop from "../models/Shop.js";
import { analyzeInventory } from "../services/inventoryService.js";
import { getOrGenerateLatestForecast } from "./inventoryController.js";
import { getSalesStatusSummary } from "../services/salesStatusService.js";
import { getForecastStatus } from "../services/forecastService.js";
import { addDaysIso, todayIso } from "../utils/dateUtils.js";

export async function getDashboardSummary(req, res, next) {
  try {
    let shopId = req.query.shop_id;
    if (!shopId) {
      const firstShop = await Shop.findOne().sort({ created_at: 1 }).lean();
      shopId = firstShop?._id;
    }

    const timeframe = req.query.timeframe || "total";
    const products = await Product.find(shopId ? { shop_id: shopId } : {})
      .sort({ product_name: 1 })
      .lean();
    const productIds = products.map((p) => p._id);

    const invRows = await Inventory.find({ product_id: { $in: productIds } }).lean();
    const invByPid = new Map(invRows.map((i) => [i.product_id.toString(), i]));

    // Real MongoDB sales aggregation for selected timeframe
    const today = todayIso();
    const daysMap = {
      "1week": 6,
      "1month": 29,
      "3months": 89,
      "1year": 364,
    };
    const match = { product_id: { $in: productIds } };
    if (daysMap[timeframe] !== undefined) {
      match.date = { $gte: addDaysIso(today, -daysMap[timeframe]), $lte: today };
    }

    const salesAgg = await Sale.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$product_id",
          units_sold: { $sum: "$quantity_sold" },
          revenue: { $sum: "$revenue" },
        },
      },
    ]);
    const salesByPid = new Map(salesAgg.map((s) => [s._id.toString(), s]));

    let totalExpectedDemand = 0;
    let totalRevenue = 0;
    let totalProfit = 0;
    let totalInventoryUnits = 0;
    let totalSalesUnits = 0;
    let stockoutRisks = 0;
    let overstockRisks = 0;
    let toReorder = 0;
    const alerts = [];
    const forecastsByProduct = [];

    for (const p of products) {
      const pid = p._id.toString();
      const inv = invByPid.get(pid);
      totalInventoryUnits += Number(inv?.current_stock ?? 0);

      const fc = await getOrGenerateLatestForecast(p, 7);
      const analysis = analyzeInventory(p, inv, fc);
      totalExpectedDemand += Number(fc.expected_demand || 0);

      const s = salesByPid.get(pid);
      const unitsSold = Number(s?.units_sold || 0);
      const rev = Number(s?.revenue || 0);
      const cost = unitsSold * Number(p.cost_price ?? p.price * 0.75);
      totalSalesUnits += unitsSold;
      totalRevenue += rev;
      totalProfit += rev - cost;

      if (analysis.stockout_risk === "HIGH" || analysis.stockout_risk === "MEDIUM") {
        stockoutRisks += 1;
        alerts.push({
          product_id: pid,
          product: p.product_name,
          type: "STOCKOUT",
          level: analysis.stockout_risk,
        });
      }
      if (analysis.overstock_risk === "HIGH" || analysis.overstock_risk === "MEDIUM") {
        overstockRisks += 1;
        alerts.push({
          product_id: pid,
          product: p.product_name,
          type: "OVERSTOCK",
          level: analysis.overstock_risk,
        });
      }
      if (analysis.reorder.recommended_reorder_qty > 0) {
        toReorder += 1;
      }

      forecastsByProduct.push({
        product_id: pid,
        product_name: p.product_name,
        category: p.category,
        units_sold: Math.round(unitsSold),
        revenue: Math.round(rev * 100) / 100,
        expected_demand_7d: fc.expected_demand,
        stockout_risk: analysis.stockout_risk,
        overstock_risk: analysis.overstock_risk,
        recommended_reorder_qty: analysis.reorder.recommended_reorder_qty,
      });
    }

    // Top 8 products ranked by actual sales for a clean, uncrowded dashboard chart
    const topForecastsForChart = [...forecastsByProduct]
      .sort((a, b) => b.units_sold - a.units_sold || b.expected_demand_7d - a.expected_demand_7d)
      .slice(0, 8);

    // Sort alerts with HIGH risk first
    alerts.sort((a, b) => (a.level === "HIGH" ? -1 : 1) - (b.level === "HIGH" ? -1 : 1));

    const [salesStatus, forecastStatus] = await Promise.all([
      getSalesStatusSummary(shopId),
      getForecastStatus(shopId),
    ]);

    return res.json({
      timeframe,
      kpis: {
        products: products.length,
        total_inventory: Math.round(totalInventoryUnits),
        total_sales_units: Math.round(totalSalesUnits),
        stockout_risks: stockoutRisks,
        overstock_risks: overstockRisks,
        products_to_reorder: toReorder,
        expected_demand_7d: Math.round(totalExpectedDemand * 10) / 10,
        total_revenue: Math.round(totalRevenue * 100) / 100,
        total_profit: Math.round(totalProfit * 100) / 100,
      },
      sales_status: salesStatus,
      forecast_status: forecastStatus,
      alerts,
      forecasts_by_product: topForecastsForChart,
    });
  } catch (err) {
    next(err);
  }
}
