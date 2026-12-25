import Product from "../models/Product.js";
import Inventory from "../models/Inventory.js";
import Sale from "../models/Sale.js";
import Forecast from "../models/Forecast.js";
import Shop from "../models/Shop.js";
import { todayIso } from "../utils/dateUtils.js";

export function formatProductWithInventory(product, inv) {
  const id = product._id.toString();
  const leadTime = inv?.supplier_lead_time ?? 3;
  return {
    id,
    _id: id,
    shop_id: product.shop_id?.toString(),
    name: product.product_name,
    product_name: product.product_name,
    category: product.category,
    price: product.price,
    selling_price: product.price,
    cost_price: product.cost_price,
    description: product.description || "",
    image: product.image || "",
    current_stock: inv?.current_stock ?? 0,
    reserved_stock: inv?.reserved_stock ?? 0,
    incoming_stock: inv?.incoming_stock ?? 0,
    incoming_delivery_date: inv?.incoming_delivery_date ?? null,
    safety_stock: inv?.safety_stock ?? 0,
    minimum_stock: inv?.safety_stock ?? 0,
    supplier_lead_time: leadTime,
    supplier_lead_time_days: leadTime,
    minimum_order_quantity: inv?.minimum_order_quantity ?? 1,
    expiry_date: inv?.expiry_date ?? null,
    created_at: product.created_at,
  };
}

async function resolveShopId(shopIdParam) {
  if (shopIdParam) return shopIdParam;
  const firstShop = await Shop.findOne().sort({ created_at: 1 });
  return firstShop?._id;
}

export async function listProducts(req, res, next) {
  try {
    const shopId = await resolveShopId(req.query.shop_id);
    const filter = shopId ? { shop_id: shopId } : {};
    if (req.query.category) filter.category = req.query.category;
    if (req.query.search) {
      filter.product_name = { $regex: req.query.search, $options: "i" };
    }

    const page = parseInt(req.query.page, 10);
    const limit = parseInt(req.query.limit, 10);

    let query = Product.find(filter).sort({ product_name: 1 });
    if (Number.isFinite(page) && Number.isFinite(limit) && limit > 0) {
      query = query.skip((Math.max(1, page) - 1) * limit).limit(limit);
    }

    const products = await query.lean();
    const inventories = await Inventory.find({
      product_id: { $in: products.map((p) => p._id) },
    }).lean();
    const invByPid = new Map(inventories.map((i) => [i.product_id.toString(), i]));

    const formatted = products.map((p) =>
      formatProductWithInventory(p, invByPid.get(p._id.toString()))
    );
    return res.json(formatted);
  } catch (err) {
    next(err);
  }
}

export async function getProduct(req, res, next) {
  try {
    const product = await Product.findById(req.params.id).lean();
    if (!product) return res.status(404).json({ detail: "Product not found" });
    const inv = await Inventory.findOne({ product_id: product._id }).lean();
    return res.json(formatProductWithInventory(product, inv));
  } catch (err) {
    next(err);
  }
}

export async function createProduct(req, res, next) {
  try {
    const shopId = await resolveShopId(req.body.shop_id);
    if (!shopId) return res.status(400).json({ detail: "No active shop found." });

    const rawName = req.body.product_name || req.body.name || "";
    const cleanName = rawName.trim();
    if (!cleanName) {
      return res.status(400).json({ detail: "Product name cannot be empty." });
    }

    const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const existing = await Product.findOne({
      shop_id: shopId,
      product_name: { $regex: `^${escaped}$`, $options: "i" },
    });
    if (existing) {
      return res.status(400).json({
        detail: `A product named '${existing.product_name}' already exists in your store.`,
      });
    }

    const price = Number(req.body.price ?? req.body.selling_price);
    const costPrice = Number(req.body.cost_price ?? price * 0.75);
    if (!Number.isFinite(price) || price <= 0) {
      return res.status(400).json({ detail: "Selling price must be greater than 0." });
    }

    const product = await Product.create({
      shop_id: shopId,
      product_name: cleanName,
      category: req.body.category || "Groceries",
      price,
      cost_price: Number.isFinite(costPrice) && costPrice >= 0 ? costPrice : 0,
      description: req.body.description || "",
      image: req.body.image || "",
    });

    const inv = await Inventory.create({
      product_id: product._id,
      current_stock: Math.max(0, Number(req.body.current_stock ?? 0)),
      reserved_stock: Math.max(0, Number(req.body.reserved_stock ?? 0)),
      incoming_stock: Math.max(0, Number(req.body.incoming_stock ?? 0)),
      incoming_delivery_date: req.body.incoming_delivery_date || null,
      safety_stock: Math.max(0, Number(req.body.safety_stock ?? req.body.minimum_stock ?? 10)),
      supplier_lead_time: Math.max(
        0,
        Number(req.body.supplier_lead_time ?? req.body.supplier_lead_time_days ?? 3)
      ),
      minimum_order_quantity: Math.max(1, Number(req.body.minimum_order_quantity ?? 1)),
      expiry_date: req.body.expiry_date || null,
      last_updated: new Date(),
    });

    return res.status(201).json(formatProductWithInventory(product, inv));
  } catch (err) {
    next(err);
  }
}

export async function updateProduct(req, res, next) {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ detail: "Product not found" });

    if (req.body.product_name || req.body.name) {
      product.product_name = (req.body.product_name || req.body.name).trim();
    }
    if (req.body.category) product.category = req.body.category;
    if (req.body.price !== undefined || req.body.selling_price !== undefined) {
      const nextPrice = Number(req.body.price ?? req.body.selling_price);
      if (nextPrice > 0) product.price = nextPrice;
    }
    if (req.body.cost_price !== undefined) {
      const nextCost = Number(req.body.cost_price);
      if (nextCost >= 0) product.cost_price = nextCost;
    }
    if (req.body.description !== undefined) product.description = req.body.description;
    if (req.body.image !== undefined) product.image = req.body.image;

    await product.save();
    const inv = await Inventory.findOne({ product_id: product._id }).lean();
    return res.json(formatProductWithInventory(product, inv));
  } catch (err) {
    next(err);
  }
}

export async function deleteProduct(req, res, next) {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ detail: "Product not found" });

    const name = product.product_name;
    await Promise.all([
      Inventory.deleteOne({ product_id: product._id }),
      Sale.deleteMany({ product_id: product._id }),
      Forecast.deleteMany({ product_id: product._id }),
      Product.deleteOne({ _id: product._id }),
    ]);

    return res.json({ status: "ok", deleted_product_id: req.params.id, name });
  } catch (err) {
    next(err);
  }
}

export async function sellProduct(req, res, next) {
  try {
    const { product_id, units_sold, discount_percentage = 0, date } = req.body;
    const qty = Number(units_sold);
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ detail: "units_sold must be a positive number." });
    }

    const [product, inv] = await Promise.all([
      Product.findById(product_id),
      Inventory.findOne({ product_id }),
    ]);
    if (!product || !inv) {
      return res.status(404).json({ detail: "Product not found" });
    }
    if (inv.current_stock < qty) {
      return res.status(400).json({
        detail: `Cannot sell ${qty} units. Current stock is only ${inv.current_stock} units.`,
      });
    }

    inv.current_stock -= qty;
    inv.last_updated = new Date();
    await inv.save();

    const saleDate = date || todayIso();
    const discount = Math.max(0, Math.min(100, Number(discount_percentage) || 0));
    const effectivePrice = product.price * (1 - discount / 100);
    const revenue = Math.round(qty * effectivePrice * 100) / 100;

    await Sale.findOneAndUpdate(
      { product_id: product._id, date: saleDate },
      {
        $setOnInsert: {
          product_name: product.product_name,
          selling_price: product.price,
          discount_percentage: discount,
        },
        $inc: { quantity_sold: qty, revenue },
      },
      { upsert: true, new: true }
    );

    return res.json({
      status: "ok",
      product_id: product._id.toString(),
      name: product.product_name,
      units_sold: qty,
      revenue_earned: revenue,
      current_stock: inv.current_stock,
    });
  } catch (err) {
    next(err);
  }
}

export async function addStock(req, res, next) {
  try {
    const { product_id, add_stock } = req.body;
    const qty = Number(add_stock);
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ detail: "add_stock must be positive." });
    }

    const [product, inv] = await Promise.all([
      Product.findById(product_id),
      Inventory.findOne({ product_id }),
    ]);
    if (!product || !inv) return res.status(404).json({ detail: "Product not found" });

    inv.current_stock += qty;
    inv.last_updated = new Date();
    await inv.save();

    return res.json({
      status: "ok",
      product_id: product._id.toString(),
      name: product.product_name,
      current_stock: inv.current_stock,
    });
  } catch (err) {
    next(err);
  }
}

export async function updatePrices(req, res, next) {
  try {
    const { product_id, selling_price, cost_price } = req.body;
    const product = await Product.findById(product_id);
    if (!product) return res.status(404).json({ detail: "Product not found" });

    if (selling_price !== undefined && Number(selling_price) > 0) {
      product.price = Number(selling_price);
    }
    if (cost_price !== undefined && Number(cost_price) >= 0) {
      product.cost_price = Number(cost_price);
    }
    await product.save();

    return res.json({
      status: "ok",
      product_id: product._id.toString(),
      name: product.product_name,
      selling_price: product.price,
      cost_price: product.cost_price,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateLeadTime(req, res, next) {
  try {
    const { product_id, lead_time_days } = req.body;
    const days = parseInt(lead_time_days, 10);
    if (!Number.isFinite(days) || days < 0) {
      return res.status(400).json({ detail: "lead_time_days must be >= 0" });
    }
    const [product, inv] = await Promise.all([
      Product.findById(product_id),
      Inventory.findOne({ product_id }),
    ]);
    if (!product || !inv) return res.status(404).json({ detail: "Product not found" });

    inv.supplier_lead_time = days;
    inv.last_updated = new Date();
    await inv.save();

    return res.json({
      status: "ok",
      product_id: product._id.toString(),
      name: product.product_name,
      supplier_lead_time_days: inv.supplier_lead_time,
    });
  } catch (err) {
    next(err);
  }
}
