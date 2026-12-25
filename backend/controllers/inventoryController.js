import Inventory from "../models/Inventory.js";
import Product from "../models/Product.js";
import Forecast from "../models/Forecast.js";
import PurchaseOrder from "../models/PurchaseOrder.js";
import { analyzeInventory } from "../services/inventoryService.js";
import { generateAndStoreForecast } from "../services/forecastService.js";
import { addDaysIso, todayIso } from "../utils/dateUtils.js";

/**
 * Retrieve the latest stored forecast batch for a product & horizon,
 * or generate one on demand if none exists yet.
 */
export async function getOrGenerateLatestForecast(product, horizonDays = 7) {
  const latestRow = await Forecast.findOne({
    product_id: product._id,
    forecast_horizon: horizonDays,
  })
    .sort({ generated_at: -1 })
    .lean();

  if (latestRow) {
    const batchRows = await Forecast.find({
      product_id: product._id,
      forecast_batch_id: latestRow.forecast_batch_id,
    })
      .sort({ forecast_date: 1 })
      .lean();

    const tomorrow = addDaysIso(todayIso(), 1);
    if (batchRows.length > 0 && batchRows[0].forecast_date >= tomorrow) {
      const vals = batchRows.map((b) => Number(b.predicted_demand));
      const sum = Math.round(vals.reduce((a, b) => a + b, 0) * 10) / 10;
      return {
        forecast_batch_id: latestRow.forecast_batch_id,
        start_date: batchRows[0].forecast_date,
        expected_demand: sum,
        avg_daily_demand: Math.round((sum / vals.length) * 10) / 10,
        peak_daily_demand: Math.round(Math.max(...vals) * 10) / 10,
        daily_forecast: batchRows.map((b) => ({
          date: b.forecast_date,
          predicted_demand: b.predicted_demand,
          day_of_week: b.day_of_week,
          is_weekend: b.is_weekend,
          is_festival: b.is_festival,
          festival_name: b.festival_name,
        })),
      };
    }
  }

  return generateAndStoreForecast({ product, horizonDays, persist: true });
}

export async function listInventory(req, res, next) {
  try {
    const filter = req.query.shop_id ? { shop_id: req.query.shop_id } : {};
    const products = await Product.find(filter).sort({ product_name: 1 }).lean();
    const invRows = await Inventory.find({
      product_id: { $in: products.map((p) => p._id) },
    }).lean();
    const invByPid = new Map(invRows.map((i) => [i.product_id.toString(), i]));

    const result = products.map((p) => {
      const inv = invByPid.get(p._id.toString());
      return {
        product_id: p._id.toString(),
        product_name: p.product_name,
        category: p.category,
        price: p.price,
        current_stock: inv?.current_stock ?? 0,
        reserved_stock: inv?.reserved_stock ?? 0,
        incoming_stock: inv?.incoming_stock ?? 0,
        incoming_delivery_date: inv?.incoming_delivery_date ?? null,
        safety_stock: inv?.safety_stock ?? 0,
        supplier_lead_time: inv?.supplier_lead_time ?? 3,
        minimum_order_quantity: inv?.minimum_order_quantity ?? 1,
        expiry_date: inv?.expiry_date ?? null,
        last_updated: inv?.last_updated ?? null,
      };
    });
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function getInventoryByProduct(req, res, next) {
  try {
    const [product, inv] = await Promise.all([
      Product.findById(req.params.productId).lean(),
      Inventory.findOne({ product_id: req.params.productId }).lean(),
    ]);
    if (!product || !inv) return res.status(404).json({ detail: "Inventory record not found" });

    return res.json({
      product_id: product._id.toString(),
      product_name: product.product_name,
      category: product.category,
      ...inv,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateInventoryByProduct(req, res, next) {
  try {
    const inv = await Inventory.findOne({ product_id: req.params.productId });
    if (!inv) return res.status(404).json({ detail: "Inventory record not found" });

    const numericFields = [
      "current_stock",
      "reserved_stock",
      "incoming_stock",
      "safety_stock",
      "supplier_lead_time",
      "minimum_order_quantity",
    ];
    for (const field of numericFields) {
      if (req.body[field] !== undefined) {
        const val = Number(req.body[field]);
        if (!Number.isFinite(val) || val < 0) {
          return res.status(400).json({ detail: `${field} must be a non-negative number.` });
        }
        inv[field] = val;
      }
    }
    if (req.body.incoming_delivery_date !== undefined) {
      inv.incoming_delivery_date = req.body.incoming_delivery_date || null;
    }
    if (req.body.expiry_date !== undefined) {
      inv.expiry_date = req.body.expiry_date || null;
    }
    inv.last_updated = new Date();
    await inv.save();
    return res.json(inv);
  } catch (err) {
    next(err);
  }
}

export async function getInventoryRisks(req, res, next) {
  try {
    const filter = req.query.shop_id ? { shop_id: req.query.shop_id } : {};
    const products = await Product.find(filter).sort({ product_name: 1 }).lean();
    const invRows = await Inventory.find({
      product_id: { $in: products.map((p) => p._id) },
    }).lean();
    const invByPid = new Map(invRows.map((i) => [i.product_id.toString(), i]));

    const out = [];
    for (const p of products) {
      const inv = invByPid.get(p._id.toString());
      const fc = await getOrGenerateLatestForecast(p, 7);
      const analysis = analyzeInventory(p, inv, fc);
      out.push({
        product_id: p._id.toString(),
        product_name: p.product_name,
        category: p.category,
        ...analysis,
      });
    }
    return res.json(out);
  } catch (err) {
    next(err);
  }
}

export async function getInventoryRecommendations(req, res, next) {
  try {
    const filter = req.query.shop_id ? { shop_id: req.query.shop_id } : {};
    const products = await Product.find(filter).sort({ product_name: 1 }).lean();
    const invRows = await Inventory.find({
      product_id: { $in: products.map((p) => p._id) },
    }).lean();
    const invByPid = new Map(invRows.map((i) => [i.product_id.toString(), i]));

    const recommendations = [];
    for (const p of products) {
      const inv = invByPid.get(p._id.toString());
      // Use 14-day forecast window so any supplier_lead_time up to 14d is covered directly
      const fc = await getOrGenerateLatestForecast(p, 14);
      const analysis = analyzeInventory(p, inv, fc);
      if (analysis.reorder.recommended_reorder_qty > 0 || analysis.stockout_risk !== "LOW") {
        recommendations.push({
          product_id: p._id.toString(),
          product_name: p.product_name,
          category: p.category,
          available_stock: analysis.available_stock,
          current_stock: analysis.current_stock,
          reserved_stock: analysis.reserved_stock,
          incoming_stock: analysis.incoming_stock,
          supplier_lead_time: analysis.supplier_lead_time,
          minimum_order_quantity: analysis.minimum_order_quantity,
          lead_time_demand: analysis.lead_time_demand,
          safety_stock: analysis.safety_stock,
          reorder_point: analysis.reorder_point,
          recommended_quantity: analysis.reorder.recommended_reorder_qty,
          reorder_qty: analysis.reorder.recommended_reorder_qty,
          stockout_risk: analysis.stockout_risk,
          expiry_date: analysis.expiry_date,
          reason: analysis.reorder.reason,
        });
      }
    }
    return res.json(recommendations);
  } catch (err) {
    next(err);
  }
}

export async function createPurchaseOrder(req, res, next) {
  try {
    const { product_id, order_quantity, supplier } = req.body;
    const product = await Product.findById(product_id);
    const inv = await Inventory.findOne({ product_id });
    if (!product || !inv) return res.status(404).json({ detail: "Product not found" });

    const fc = await getOrGenerateLatestForecast(product, 14);
    const analysis = analyzeInventory(product, inv, fc);
    const recommendedQty = analysis.reorder.recommended_reorder_qty;
    const finalOrderQty = Number(order_quantity ?? recommendedQty);
    if (!Number.isFinite(finalOrderQty) || finalOrderQty <= 0) {
      return res.status(400).json({ detail: "order_quantity must be greater than 0." });
    }

    const orderDate = todayIso();
    const expectedDelivery = addDaysIso(orderDate, inv.supplier_lead_time || 3);

    const po = await PurchaseOrder.create({
      product_id: product._id,
      product_name: product.product_name,
      recommended_quantity: recommendedQty,
      order_quantity: finalOrderQty,
      supplier: supplier || "Primary Supermarket Distributor",
      order_date: orderDate,
      expected_delivery_date: expectedDelivery,
      status: "ordered",
    });

    // Reflect incoming stock in Inventory
    inv.incoming_stock += finalOrderQty;
    inv.incoming_delivery_date = expectedDelivery;
    inv.last_updated = new Date();
    await inv.save();

    return res.status(201).json(po);
  } catch (err) {
    next(err);
  }
}

export async function listPurchaseOrders(_req, res, next) {
  try {
    const orders = await PurchaseOrder.find().sort({ created_at: -1 }).limit(100).lean();
    return res.json(orders);
  } catch (err) {
    next(err);
  }
}

export async function receivePurchaseOrder(req, res, next) {
  try {
    const po = await PurchaseOrder.findById(req.params.id);
    if (!po) return res.status(404).json({ detail: "Purchase order not found" });
    if (po.status === "received") {
      return res.status(400).json({ detail: "Purchase order has already been marked received." });
    }

    po.status = "received";
    await po.save();

    const inv = await Inventory.findOne({ product_id: po.product_id });
    if (inv) {
      inv.current_stock += po.order_quantity;
      inv.incoming_stock = Math.max(0, inv.incoming_stock - po.order_quantity);
      if (inv.incoming_stock === 0) inv.incoming_delivery_date = null;
      inv.last_updated = new Date();
      await inv.save();
    }

    return res.json({ status: "ok", purchase_order: po });
  } catch (err) {
    next(err);
  }
}
