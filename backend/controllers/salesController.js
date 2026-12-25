import Sale from "../models/Sale.js";
import Product from "../models/Product.js";
import Inventory from "../models/Inventory.js";
import Shop from "../models/Shop.js";
import DailySalesStatus from "../models/DailySalesStatus.js";
import { addDaysIso, todayIso } from "../utils/dateUtils.js";
import {
  getDailyProductSalesSheet,
  getSalesStatusSummary,
} from "../services/salesStatusService.js";
import { generateAndStoreForecast } from "../services/forecastService.js";

function normalizeDateInput(rawDate) {
  if (!rawDate) return null;
  const s = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const dt = new Date(`${s}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === s) return s;
    return null;
  }
  const ddmmyyyy = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (ddmmyyyy) {
    const iso = `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
    const dt = new Date(`${iso}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === iso) return iso;
  }
  return null;
}

function parseCsvLines(csvText) {
  const lines = String(csvText || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };

  const splitRow = (line) => {
    const out = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const rawHeaders = splitRow(lines[0]).map((h) => h.toLowerCase().trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitRow(lines[i]);
    const obj = { _rowNumber: i + 1 };
    rawHeaders.forEach((h, idx) => {
      obj[h] = vals[idx] ?? "";
    });
    rows.push(obj);
  }
  return { headers: rawHeaders, rows };
}

async function resolveShopId(shopIdParam) {
  if (shopIdParam) return shopIdParam;
  const firstShop = await Shop.findOne().sort({ created_at: 1 }).lean();
  return firstShop?._id;
}

export async function listSales(req, res, next) {
  try {
    const filter = {};
    if (req.query.product_id) filter.product_id = req.query.product_id;
    if (req.query.date) filter.date = req.query.date;
    if (req.query.start_date || req.query.end_date) {
      filter.date = {};
      if (req.query.start_date) filter.date.$gte = req.query.start_date;
      if (req.query.end_date) filter.date.$lte = req.query.end_date;
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 100));

    const [rows, total] = await Promise.all([
      Sale.find(filter)
        .sort({ date: -1, product_name: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Sale.countDocuments(filter),
    ]);

    return res.json({
      page,
      limit,
      total,
      sales: rows,
    });
  } catch (err) {
    next(err);
  }
}

export async function getProductSales(req, res, next) {
  try {
    const limit = Math.min(365, Math.max(1, parseInt(req.query.days, 10) || 90));
    const rows = await Sale.find({ product_id: req.params.productId })
      .sort({ date: -1 })
      .limit(limit)
      .lean();
    return res.json(rows.reverse());
  } catch (err) {
    next(err);
  }
}

export async function getSalesStatus(req, res, next) {
  try {
    const shopId = await resolveShopId(req.query.shop_id);
    const summary = await getSalesStatusSummary(shopId);
    if (req.query.date) {
      const normalized = normalizeDateInput(req.query.date);
      if (!normalized) {
        return res.status(400).json({ detail: "Invalid date format. Use YYYY-MM-DD." });
      }
      const sheet = await getDailyProductSalesSheet(shopId, normalized);
      return res.json({ ...summary, sheet });
    }
    return res.json(summary);
  } catch (err) {
    next(err);
  }
}

export async function setDayStatus(req, res, next) {
  try {
    const shopId = await resolveShopId(req.body.shop_id);
    const dateStr = normalizeDateInput(req.body.date);
    const status = req.body.status;
    if (!dateStr || !["open", "closed", "finalized"].includes(status)) {
      return res.status(400).json({
        detail: "Valid date (YYYY-MM-DD) and status (open, closed, finalized) are required.",
      });
    }
    const doc = await DailySalesStatus.findOneAndUpdate(
      { shop_id: shopId, date: dateStr },
      { status, note: req.body.note || "" },
      { upsert: true, new: true }
    );
    return res.json(doc);
  } catch (err) {
    next(err);
  }
}

export async function confirmZeroSales(req, res, next) {
  try {
    const shopId = await resolveShopId(req.body.shop_id);
    const dateStr = normalizeDateInput(req.body.date);
    if (!dateStr || dateStr > todayIso()) {
      return res.status(400).json({ detail: "Valid non-future date (YYYY-MM-DD) is required." });
    }

    const filter = shopId ? { shop_id: shopId } : {};
    if (Array.isArray(req.body.product_ids) && req.body.product_ids.length > 0) {
      filter._id = { $in: req.body.product_ids };
    }
    const products = await Product.find(filter).lean();
    const existing = await Sale.find({
      product_id: { $in: products.map((p) => p._id) },
      date: dateStr,
    }).lean();
    const existingPids = new Set(existing.map((s) => s.product_id.toString()));

    const docs = [];
    for (const p of products) {
      if (existingPids.has(p._id.toString())) continue;
      docs.push({
        product_id: p._id,
        product_name: p.product_name,
        date: dateStr,
        quantity_sold: 0,
        selling_price: p.price,
        discount_percentage: 0,
        revenue: 0,
        status: "confirmed_zero",
        is_zero_confirmed: true,
      });
    }

    if (docs.length > 0) {
      await Sale.insertMany(docs);
    }

    return res.json({
      status: "ok",
      date: dateStr,
      confirmed_zero_count: docs.length,
    });
  } catch (err) {
    next(err);
  }
}

export async function createSale(req, res, next) {
  try {
    const today = todayIso();

    // Batch mode: { date, entries: [...], auto_regenerate }
    if (Array.isArray(req.body.entries)) {
      const batchDate = normalizeDateInput(req.body.date || today);
      if (!batchDate || batchDate > today) {
        return res.status(400).json({ detail: "Valid non-future sales date is required." });
      }

      const entries = req.body.entries;
      if (entries.length === 0) {
        return res.status(400).json({ detail: "At least one sales entry is required." });
      }

      const productIds = [...new Set(entries.map((e) => e.product_id).filter(Boolean))];
      const [products, existingSales] = await Promise.all([
        Product.find({ _id: { $in: productIds } }).lean(),
        Sale.find({ product_id: { $in: productIds }, date: batchDate }).lean(),
      ]);
      const productById = new Map(products.map((p) => [p._id.toString(), p]));
      const existingByPid = new Map(existingSales.map((s) => [s.product_id.toString(), s]));

      const saved = [];
      const errors = [];
      const affectedProducts = [];

      for (const entry of entries) {
        const pid = String(entry.product_id || "");
        const product = productById.get(pid);
        if (!product) {
          errors.push({ product_id: pid, reason: "Product not found." });
          continue;
        }
        const qty = Number(entry.quantity_sold);
        if (!Number.isFinite(qty) || qty < 0) {
          errors.push({ product_name: product.product_name, reason: "Quantity must be >= 0." });
          continue;
        }
        const confirmZero = Boolean(entry.confirm_zero);
        if (qty === 0 && !confirmZero) {
          errors.push({
            product_name: product.product_name,
            reason: "Zero sales must be explicitly confirmed.",
          });
          continue;
        }
        const unitPrice = Number(entry.selling_price ?? product.price);
        if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
          errors.push({ product_name: product.product_name, reason: "Selling price must be > 0." });
          continue;
        }
        const discount = Math.max(0, Math.min(100, Number(entry.discount_percentage ?? 0) || 0));
        const revenue = Math.round(qty * unitPrice * (1 - discount / 100) * 100) / 100;
        const saleStatus = qty === 0 ? "confirmed_zero" : "recorded";

        const existing = existingByPid.get(pid);
        if (existing) {
          if (entry.overwrite) {
            const oldQty = Number(existing.quantity_sold || 0);
            const updated = await Sale.findByIdAndUpdate(
              existing._id,
              {
                quantity_sold: qty,
                selling_price: unitPrice,
                discount_percentage: discount,
                revenue,
                status: saleStatus,
                is_zero_confirmed: qty === 0,
              },
              { new: true }
            );
            if (batchDate === today && req.body.update_stock !== false) {
              const inv = await Inventory.findOne({ product_id: product._id });
              if (inv) {
                inv.current_stock = Math.max(0, inv.current_stock - (qty - oldQty));
                inv.last_updated = new Date();
                await inv.save();
              }
            }
            saved.push(updated);
            affectedProducts.push(product);
          } else {
            errors.push({
              product_name: product.product_name,
              reason: `Duplicate record already exists for ${batchDate}. Use Edit to modify it.`,
            });
          }
          continue;
        }

        const doc = await Sale.create({
          product_id: product._id,
          product_name: product.product_name,
          date: batchDate,
          quantity_sold: qty,
          selling_price: unitPrice,
          discount_percentage: discount,
          revenue,
          status: saleStatus,
          is_zero_confirmed: qty === 0,
        });
        if (batchDate === today && req.body.update_stock !== false && qty > 0) {
          const inv = await Inventory.findOne({ product_id: product._id });
          if (inv) {
            inv.current_stock = Math.max(0, inv.current_stock - qty);
            inv.last_updated = new Date();
            await inv.save();
          }
        }
        saved.push(doc);
        affectedProducts.push(product);
      }

      if (saved.length === 0 && errors.length > 0) {
        return res.status(400).json({ detail: errors[0].reason, errors });
      }

      let forecastRegeneration = null;
      if (req.body.auto_regenerate && affectedProducts.length > 0) {
        let regenerated = 0;
        let regenError = null;
        for (const p of affectedProducts) {
          try {
            await generateAndStoreForecast({ product: p, horizonDays: 7, persist: true });
            regenerated += 1;
          } catch (err) {
            regenError = err.message;
          }
        }
        forecastRegeneration = {
          regenerated_products: regenerated,
          error: regenError,
        };
      }

      return res.status(201).json({
        date: batchDate,
        saved_count: saved.length,
        rejected_count: errors.length,
        errors,
        forecast_regeneration: forecastRegeneration,
      });
    }

    // Single sale record mode
    const {
      product_id,
      date,
      quantity_sold,
      selling_price,
      discount_percentage = 0,
      confirm_zero = false,
      accumulate = false,
      auto_regenerate = false,
    } = req.body;

    const qty = Number(quantity_sold);
    if (!product_id || !Number.isFinite(qty) || qty < 0) {
      return res.status(400).json({ detail: "product_id and non-negative quantity_sold are required." });
    }
    if (qty === 0 && !confirm_zero) {
      return res.status(400).json({
        detail: "Zero sales require explicit confirmation (confirm_zero: true).",
      });
    }

    const saleDate = normalizeDateInput(date || today);
    if (!saleDate || saleDate > today) {
      return res.status(400).json({ detail: "Valid non-future date (YYYY-MM-DD) is required." });
    }

    const product = await Product.findById(product_id);
    if (!product) return res.status(404).json({ detail: "Product not found" });

    const inv = await Inventory.findOne({ product_id: product._id });
    if (saleDate === today && inv && inv.current_stock < qty && req.body.update_stock !== false) {
      return res.status(400).json({
        detail: `Insufficient stock (${inv.current_stock} available) for sale of ${qty} units.`,
      });
    }

    const unitPrice = Number(selling_price ?? product.price);
    const discount = Math.max(0, Math.min(100, Number(discount_percentage) || 0));
    const revenue = Math.round(qty * unitPrice * (1 - discount / 100) * 100) / 100;

    const existing = await Sale.findOne({ product_id: product._id, date: saleDate });
    if (existing && !accumulate) {
      return res.status(409).json({
        detail: `A daily sales record already exists for ${product.product_name} on ${saleDate}.`,
      });
    }

    let record;
    if (existing && accumulate) {
      existing.quantity_sold += qty;
      existing.revenue = Math.round((existing.revenue + revenue) * 100) / 100;
      if (existing.quantity_sold > 0) {
        existing.status = "recorded";
        existing.is_zero_confirmed = false;
      }
      record = await existing.save();
    } else {
      record = await Sale.create({
        product_id: product._id,
        product_name: product.product_name,
        date: saleDate,
        quantity_sold: qty,
        selling_price: unitPrice,
        discount_percentage: discount,
        revenue,
        status: qty === 0 ? "confirmed_zero" : "recorded",
        is_zero_confirmed: qty === 0,
      });
    }

    if (saleDate === today && inv && qty > 0 && req.body.update_stock !== false) {
      inv.current_stock = Math.max(0, inv.current_stock - qty);
      inv.last_updated = new Date();
      await inv.save();
    }

    let forecastRegeneration = null;
    if (auto_regenerate) {
      try {
        const fc = await generateAndStoreForecast({ product, horizonDays: 7, persist: true });
        forecastRegeneration = { status: "ok", forecast_batch_id: fc.forecast_batch_id };
      } catch (err) {
        forecastRegeneration = { status: "failed", error: err.message };
      }
    }

    return res.status(201).json({
      ...record.toObject(),
      forecast_regeneration: forecastRegeneration,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateSale(req, res, next) {
  try {
    const sale = await Sale.findById(req.params.id);
    if (!sale) return res.status(404).json({ detail: "Sales record not found." });

    const nextQty =
      req.body.quantity_sold !== undefined ? Number(req.body.quantity_sold) : sale.quantity_sold;
    if (!Number.isFinite(nextQty) || nextQty < 0) {
      return res.status(400).json({ detail: "quantity_sold must be a non-negative number." });
    }
    const confirmZero = Boolean(req.body.confirm_zero);
    if (nextQty === 0 && !confirmZero && !sale.is_zero_confirmed) {
      return res.status(400).json({
        detail: "Zero sales require explicit confirmation (confirm_zero: true).",
      });
    }

    const nextPrice =
      req.body.selling_price !== undefined ? Number(req.body.selling_price) : sale.selling_price;
    if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
      return res.status(400).json({ detail: "selling_price must be > 0." });
    }

    const nextDiscount =
      req.body.discount_percentage !== undefined
        ? Math.max(0, Math.min(100, Number(req.body.discount_percentage) || 0))
        : sale.discount_percentage;

    const qtyDelta = nextQty - sale.quantity_sold;
    sale.quantity_sold = nextQty;
    sale.selling_price = nextPrice;
    sale.discount_percentage = nextDiscount;
    sale.revenue = Math.round(nextQty * nextPrice * (1 - nextDiscount / 100) * 100) / 100;
    sale.status = nextQty === 0 ? "confirmed_zero" : "recorded";
    sale.is_zero_confirmed = nextQty === 0;
    await sale.save();

    if (req.body.adjust_inventory && qtyDelta !== 0) {
      const inv = await Inventory.findOne({ product_id: sale.product_id });
      if (inv) {
        inv.current_stock = Math.max(0, inv.current_stock - qtyDelta);
        inv.last_updated = new Date();
        await inv.save();
      }
    }

    let forecastRegeneration = null;
    if (req.body.auto_regenerate) {
      try {
        const product = await Product.findById(sale.product_id).lean();
        if (product) {
          const fc = await generateAndStoreForecast({ product, horizonDays: 7, persist: true });
          forecastRegeneration = { status: "ok", forecast_batch_id: fc.forecast_batch_id };
        }
      } catch (err) {
        forecastRegeneration = { status: "failed", error: err.message };
      }
    }

    return res.json({
      ...sale.toObject(),
      forecast_regeneration: forecastRegeneration,
    });
  } catch (err) {
    next(err);
  }
}

export async function importSalesCsv(req, res, next) {
  try {
    const shopId = await resolveShopId(req.body.shop_id);
    const dryRun = Boolean(req.body.dry_run);
    const autoRegenerate = Boolean(req.body.auto_regenerate);
    const today = todayIso();

    let rawRows = [];
    let headers = [];

    if (req.body.csv_text) {
      const parsed = parseCsvLines(req.body.csv_text);
      headers = parsed.headers;
      rawRows = parsed.rows;
    } else if (Array.isArray(req.body.rows)) {
      rawRows = req.body.rows.map((r, i) => ({ _rowNumber: i + 2, ...r }));
      if (rawRows.length > 0) {
        headers = Object.keys(rawRows[0]).map((k) => k.toLowerCase());
      }
    } else {
      return res.status(400).json({ detail: "Provide csv_text or rows for import." });
    }

    if (rawRows.length === 0) {
      return res.status(400).json({ detail: "CSV contains no data rows." });
    }

    const hasProductCol = headers.includes("product_name") || headers.includes("product_id");
    const hasDateCol = headers.includes("date");
    const hasQtyCol = headers.includes("quantity_sold");
    if (!hasProductCol || !hasDateCol || !hasQtyCol) {
      return res.status(400).json({
        detail:
          "Missing required CSV columns. Expected: (product_name or product_id), date, quantity_sold.",
      });
    }

    const products = await Product.find(shopId ? { shop_id: shopId } : {}).lean();
    const byId = new Map(products.map((p) => [p._id.toString(), p]));
    const byNameLower = new Map(products.map((p) => [p.product_name.trim().toLowerCase(), p]));

    // Fetch existing sales for products to check duplicates cleanly
    const existingSales = await Sale.find({
      product_id: { $in: products.map((p) => p._id) },
    })
      .select("product_id date")
      .lean();
    const existingKeys = new Set(existingSales.map((s) => `${s.product_id.toString()}|${s.date}`));
    const seenCsvKeys = new Set();

    const validDocs = [];
    const previewRows = [];
    const errors = [];
    const affectedProductsMap = new Map();

    for (const row of rawRows) {
      const rowNum = row._rowNumber || 0;
      const pIdRaw = row.product_id ? String(row.product_id).trim() : "";
      const pNameRaw = row.product_name ? String(row.product_name).trim() : "";
      const product =
        (pIdRaw && byId.get(pIdRaw)) || (pNameRaw && byNameLower.get(pNameRaw.toLowerCase()));

      if (!product) {
        errors.push({
          row: rowNum,
          product: pNameRaw || pIdRaw || "(missing)",
          date: row.date || "",
          reason: "Product does not exist in MongoDB catalog.",
        });
        continue;
      }

      const isoDate = normalizeDateInput(row.date);
      if (!isoDate) {
        errors.push({
          row: rowNum,
          product: product.product_name,
          date: row.date || "",
          reason: "Invalid date format (expected YYYY-MM-DD or DD-MM-YYYY).",
        });
        continue;
      }
      if (isoDate > today) {
        errors.push({
          row: rowNum,
          product: product.product_name,
          date: isoDate,
          reason: `Cannot import actual sales for future date (${isoDate} > ${today}).`,
        });
        continue;
      }

      const qty = Number(row.quantity_sold);
      if (row.quantity_sold === "" || !Number.isFinite(qty) || qty < 0) {
        errors.push({
          row: rowNum,
          product: product.product_name,
          date: isoDate,
          reason: "quantity_sold must be a valid number >= 0.",
        });
        continue;
      }

      const confirmZeroRaw = String(row.confirm_zero ?? "").trim().toLowerCase();
      const confirmZero = ["true", "1", "yes", "y"].includes(confirmZeroRaw);
      if (qty === 0 && !confirmZero) {
        errors.push({
          row: rowNum,
          product: product.product_name,
          date: isoDate,
          reason: "quantity_sold is 0 without confirm_zero=true.",
        });
        continue;
      }

      const sellingPrice =
        row.selling_price !== undefined && String(row.selling_price).trim() !== ""
          ? Number(row.selling_price)
          : product.price;
      if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) {
        errors.push({
          row: rowNum,
          product: product.product_name,
          date: isoDate,
          reason: "selling_price must be a positive number.",
        });
        continue;
      }

      const discountPct =
        row.discount_percentage !== undefined && String(row.discount_percentage).trim() !== ""
          ? Number(row.discount_percentage)
          : 0;
      if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) {
        errors.push({
          row: rowNum,
          product: product.product_name,
          date: isoDate,
          reason: "discount_percentage must be between 0 and 100.",
        });
        continue;
      }

      const key = `${product._id.toString()}|${isoDate}`;
      if (seenCsvKeys.has(key)) {
        errors.push({
          row: rowNum,
          product: product.product_name,
          date: isoDate,
          reason: "Duplicate product-date row within CSV.",
        });
        continue;
      }
      if (existingKeys.has(key)) {
        errors.push({
          row: rowNum,
          product: product.product_name,
          date: isoDate,
          reason: `Actual sales record already exists in MongoDB for ${isoDate}.`,
        });
        continue;
      }
      seenCsvKeys.add(key);

      const computedRevenue =
        row.revenue !== undefined && String(row.revenue).trim() !== "" && Number.isFinite(Number(row.revenue))
          ? Math.round(Number(row.revenue) * 100) / 100
          : Math.round(qty * sellingPrice * (1 - discountPct / 100) * 100) / 100;

      const doc = {
        product_id: product._id,
        product_name: product.product_name,
        date: isoDate,
        quantity_sold: qty,
        selling_price: sellingPrice,
        discount_percentage: discountPct,
        revenue: computedRevenue,
        status: qty === 0 ? "confirmed_zero" : "recorded",
        is_zero_confirmed: qty === 0,
      };
      validDocs.push(doc);
      affectedProductsMap.set(product._id.toString(), product);
      previewRows.push({
        row: rowNum,
        product_id: product._id.toString(),
        product_name: product.product_name,
        date: isoDate,
        quantity_sold: qty,
        selling_price: sellingPrice,
        discount_percentage: discountPct,
        revenue: computedRevenue,
        status: doc.status,
      });
    }

    let importedCount = 0;
    let forecastRegeneration = null;

    if (!dryRun && validDocs.length > 0) {
      await Sale.insertMany(validDocs);
      importedCount = validDocs.length;

      // Adjust inventory only for records dated today
      for (const d of validDocs) {
        if (d.date === today && d.quantity_sold > 0) {
          const inv = await Inventory.findOne({ product_id: d.product_id });
          if (inv) {
            inv.current_stock = Math.max(0, inv.current_stock - d.quantity_sold);
            inv.last_updated = new Date();
            await inv.save();
          }
        }
      }

      if (autoRegenerate) {
        let regenerated = 0;
        let regenError = null;
        for (const p of affectedProductsMap.values()) {
          try {
            await generateAndStoreForecast({ product: p, horizonDays: 7, persist: true });
            regenerated += 1;
          } catch (err) {
            regenError = err.message;
          }
        }
        forecastRegeneration = {
          regenerated_products: regenerated,
          error: regenError,
        };
      }
    }

    return res.json({
      dry_run: dryRun,
      total_rows: rawRows.length,
      valid_count: validDocs.length,
      rejected_count: errors.length,
      imported_count: importedCount,
      preview_rows: previewRows.slice(0, 100),
      errors,
      affected_product_ids: Array.from(affectedProductsMap.keys()),
      forecast_regeneration: forecastRegeneration,
    });
  } catch (err) {
    next(err);
  }
}

export async function getSalesReport(req, res, next) {
  try {
    const { shop_id, range = "month", search, category, start_date, end_date } = req.query;
    const productFilter = shop_id ? { shop_id } : {};
    const allShopProducts = await Product.find(productFilter).sort({ product_name: 1 }).lean();
    const categories = [...new Set(allShopProducts.map((p) => p.category).filter(Boolean))].sort();

    let filteredProducts = allShopProducts;
    if (category) {
      filteredProducts = filteredProducts.filter((p) => p.category === category);
    }
    if (search) {
      const q = search.trim().toLowerCase();
      filteredProducts = filteredProducts.filter((p) => p.product_name.toLowerCase().includes(q));
    }

    const today = todayIso();
    let dateFilter = {};
    if (range === "today") {
      dateFilter = { $gte: today, $lte: today };
    } else if (range === "week") {
      dateFilter = { $gte: addDaysIso(today, -6), $lte: today };
    } else if (range === "month") {
      dateFilter = { $gte: addDaysIso(today, -29), $lte: today };
    } else if (range === "custom" && (start_date || end_date)) {
      if (start_date) dateFilter.$gte = start_date;
      if (end_date) dateFilter.$lte = end_date;
    } else {
      dateFilter = { $gte: addDaysIso(today, -29), $lte: today };
    }

    const productIds = filteredProducts.map((p) => p._id);
    const salesAgg = await Sale.aggregate([
      {
        $match: {
          product_id: { $in: productIds },
          ...(Object.keys(dateFilter).length ? { date: dateFilter } : {}),
        },
      },
      {
        $group: {
          _id: "$product_id",
          units_sold: { $sum: "$quantity_sold" },
          revenue: { $sum: "$revenue" },
        },
      },
    ]);

    const aggByPid = new Map(salesAgg.map((a) => [a._id.toString(), a]));
    let totalUnits = 0;
    let totalRev = 0;
    let totalProf = 0;

    const breakdown = filteredProducts.map((p) => {
      const row = aggByPid.get(p._id.toString());
      const unitsSold = Math.round((row?.units_sold || 0) * 10) / 10;
      const revenue = Math.round((row?.revenue || 0) * 100) / 100;
      const cost = unitsSold * Number(p.cost_price ?? p.price * 0.75);
      const profit = Math.round((revenue - cost) * 100) / 100;
      const marginPct = revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : 0;

      totalUnits += unitsSold;
      totalRev += revenue;
      totalProf += profit;

      return {
        product_id: p._id.toString(),
        product_name: p.product_name,
        category: p.category,
        units_sold: unitsSold,
        revenue,
        profit,
        margin_pct: marginPct,
      };
    });

    return res.json({
      products: breakdown,
      categories,
      totals: {
        units_sold: Math.round(totalUnits * 10) / 10,
        revenue: Math.round(totalRev * 100) / 100,
        profit: Math.round(totalProf * 100) / 100,
      },
    });
  } catch (err) {
    next(err);
  }
}
