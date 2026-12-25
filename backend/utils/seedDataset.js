import fs from "fs";
import path from "path";
import readline from "readline";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { connectDB } from "../config/db.js";
import Shop from "../models/Shop.js";
import Product from "../models/Product.js";
import Inventory from "../models/Inventory.js";
import Sale from "../models/Sale.js";
import Forecast from "../models/Forecast.js";
import CalendarPromotion from "../models/CalendarPromotion.js";
import PurchaseOrder from "../models/PurchaseOrder.js";
import { addDaysIso } from "./dateUtils.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const CSV_PATH = path.resolve(__dirname, "../../dataset/supermarket_sales.csv");

const FESTIVALS_2026_2027 = [
  { date: "2026-01-01", festival_name: "New Year" },
  { date: "2026-01-14", festival_name: "Sankranti" },
  { date: "2026-03-04", festival_name: "Holi" },
  { date: "2026-03-19", festival_name: "Ugadi" },
  { date: "2026-03-21", festival_name: "Eid" },
  { date: "2026-09-14", festival_name: "Ganesh Chaturthi" },
  { date: "2026-10-20", festival_name: "Dussehra" },
  { date: "2026-11-08", festival_name: "Diwali" },
  { date: "2026-12-25", festival_name: "Christmas" },
  { date: "2027-01-01", festival_name: "New Year" },
  { date: "2027-01-14", festival_name: "Sankranti" },
  { date: "2027-03-10", festival_name: "Eid" },
  { date: "2027-03-22", festival_name: "Holi" },
  { date: "2027-04-07", festival_name: "Ugadi" },
  { date: "2027-09-04", festival_name: "Ganesh Chaturthi" },
  { date: "2027-10-09", festival_name: "Dussehra" },
  { date: "2027-10-29", festival_name: "Diwali" },
  { date: "2027-12-25", festival_name: "Christmas" },
];

function ddmmyyyyToIso(ddmmyyyy) {
  const [dd, mm, yyyy] = ddmmyyyy.split("-");
  return `${yyyy}-${mm}-${dd}`;
}

async function seed() {
  await connectDB();

  const existingCount = await Product.countDocuments();
  const forceReset = process.argv.includes("--reset");
  if (existingCount > 0 && !forceReset) {
    console.log(`Database already has ${existingCount} products. Pass --reset to reseed.`);
    process.exit(0);
  }

  if (forceReset) {
    await Promise.all([
      Shop.deleteMany({}),
      Product.deleteMany({}),
      Inventory.deleteMany({}),
      Sale.deleteMany({}),
      Forecast.deleteMany({}),
      CalendarPromotion.deleteMany({}),
      PurchaseOrder.deleteMany({}),
    ]);
    console.log("Cleared existing MongoDB collections.");
  }

  const shop = await Shop.create({
    name: "FreshBasket Supermarket",
    shop_type: "Supermarket",
    location: "Bengaluru, Karnataka",
    username: "demo_owner",
    email: "demo@forecastiq.internal",
  });

  // Read CSV and keep recent 120 days per product
  const productRowsMap = new Map();
  let maxCsvDate = "2000-01-01";

  const rl = readline.createInterface({
    input: fs.createReadStream(CSV_PATH, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });

  let isHeader = true;
  for await (const line of rl) {
    if (!line.trim()) continue;
    if (isHeader) {
      isHeader = false;
      continue;
    }
    const cols = line.split(",");
    const productName = cols[0];
    const category = cols[1];
    const isoDate = ddmmyyyyToIso(cols[2]);
    const price = parseFloat(cols[3]);
    const discountPct = parseFloat(cols[4]);
    const quantitySold = parseFloat(cols[20]); // actual demand on that date

    if (isoDate > maxCsvDate) maxCsvDate = isoDate;

    if (!productRowsMap.has(productName)) {
      productRowsMap.set(productName, {
        product_name: productName,
        category,
        rows: [],
      });
    }
    productRowsMap.get(productName).rows.push({
      isoDate,
      price,
      discountPct,
      quantitySold,
    });
  }

  // Shift dates by an exact integer multiple of 7 days so weekday/weekend periodicity is preserved
  const todayStr = new Date().toISOString().slice(0, 10);
  const diffDays = Math.floor(
    (new Date(`${todayStr}T00:00:00Z`) - new Date(`${maxCsvDate}T00:00:00Z`)) / 86400000
  );
  const shiftDays = Math.max(0, Math.floor((diffDays - 1) / 7) * 7);

  const perishableCats = new Set(["Dairy", "Bakery", "Fruits", "Vegetables"]);
  const saleDocs = [];
  const invDocs = [];

  let idx = 0;
  for (const [, pInfo] of productRowsMap) {
    pInfo.rows.sort((a, b) => a.isoDate.localeCompare(b.isoDate));
    const recentRows = pInfo.rows.slice(-120);
    const latest = recentRows[recentRows.length - 1];

    const product = await Product.create({
      shop_id: shop._id,
      product_name: pInfo.product_name,
      category: pInfo.category,
      price: latest.price,
      cost_price: Math.round(latest.price * 0.74 * 100) / 100,
      description: `${pInfo.category} item tracked with historical daily sales`,
    });

    const last30 = recentRows.slice(-30);
    const avgDaily =
      last30.reduce((s, r) => s + r.quantitySold, 0) / Math.max(1, last30.length);

    // Realistic inventory spread: ~17% low-stock (risk), ~17% overstock, ~66% balanced
    let stockDays = 10;
    if (idx % 6 === 0) stockDays = 2.5; // stockout risk
    else if (idx % 6 === 3) stockDays = 28; // overstock risk

    const currentStock = Math.max(5, Math.round(avgDaily * stockDays));
    const reservedStock = idx % 5 === 0 ? Math.min(Math.floor(currentStock * 0.15), 10) : 0;
    const leadTime = (idx % 4) + 1; // 1 to 4 days
    const incomingStock = idx % 7 === 1 ? Math.round(avgDaily * 3) : 0;
    const incomingDeliveryDate = incomingStock > 0 ? addDaysIso(todayStr, Math.min(2, leadTime)) : null;
    const safetyStock = Math.max(5, Math.round(avgDaily * 2));
    const moq = avgDaily > 25 ? 20 : avgDaily > 10 ? 10 : 5;
    const expiryDate = perishableCats.has(pInfo.category)
      ? addDaysIso(todayStr, idx % 6 === 0 ? 6 : 14)
      : null;

    invDocs.push({
      product_id: product._id,
      current_stock: currentStock,
      reserved_stock: reservedStock,
      incoming_stock: incomingStock,
      incoming_delivery_date: incomingDeliveryDate,
      safety_stock: safetyStock,
      supplier_lead_time: leadTime,
      minimum_order_quantity: moq,
      expiry_date: expiryDate,
      last_updated: new Date(),
    });

    for (const r of recentRows) {
      const shiftedDate = addDaysIso(r.isoDate, shiftDays);
      const effectivePrice = r.price * (1 - r.discountPct / 100);
      saleDocs.push({
        product_id: product._id,
        product_name: pInfo.product_name,
        date: shiftedDate,
        quantity_sold: r.quantitySold,
        selling_price: r.price,
        discount_percentage: r.discountPct,
        revenue: Math.round(r.quantitySold * effectivePrice * 100) / 100,
      });
    }

    idx += 1;
  }

  await Inventory.insertMany(invDocs);
  await Sale.insertMany(saleDocs);

  const calDocs = FESTIVALS_2026_2027.map((f) => ({
    date: f.date,
    festival_name: f.festival_name,
    is_festival: 1,
    promotion_active: 1,
    discount_percentage: 10,
    product_id: null,
  }));
  await CalendarPromotion.insertMany(calDocs);

  console.log(
    `Seeded shop "${shop.name}" with ${idx} products, ${saleDocs.length} daily sales (shifted +${shiftDays}d), ${invDocs.length} inventory records, and ${calDocs.length} festival calendar entries.`
  );
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed error:", err);
  process.exit(1);
});
