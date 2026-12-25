/**
 * Inventory Management Tool (backend/ai-service/tools/inventoryTools.js)
 *
 * Why this tool exists:
 * Answers questions about current stock, reserved stock, incoming shipments,
 * expected delivery dates, safety stock, supplier lead time, minimum order
 * quantity (MOQ), low-stock items, and products approaching expiry.
 *
 * How it interacts with MongoDB:
 * Joins `Product` and `Inventory` collections using `product_id` (read-only),
 * scoped by `shop_id`. Computes `available_stock = current_stock - reserved_stock + incoming_stock`
 * (also showing on-hand vs reserved separately so numbers are completely transparent).
 *
 * When the agent calls it:
 * LangChain invokes `get_inventory` whenever the user asks how much stock is
 * available, which items are low/expiring, or what incoming deliveries exist.
 */
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import Inventory from "../../models/Inventory.js";
import Product from "../../models/Product.js";
import {
  findMatchingProducts,
  findMultipleProducts,
  resolveShopId,
} from "../utils/productMatcher.js";
import { diffDaysIso, todayIso } from "../../utils/dateUtils.js";

function formatInventoryRecord(product, inv, includeFullSpecs = false) {
  const today = todayIso();
  const current = Number(inv?.current_stock ?? 0);
  const reserved = Number(inv?.reserved_stock ?? 0);
  const incoming = Number(inv?.incoming_stock ?? 0);
  const safety = Number(inv?.safety_stock ?? 0);
  const netOnHand = Math.max(0, current - reserved);
  const availableWithIncoming = Math.max(0, current - reserved + incoming);
  const daysUntilExpiry = inv?.expiry_date ? diffDaysIso(today, inv.expiry_date) : null;

  const summary = {
    product_name: product.product_name,
    category: product.category,
    current_stock: current,
    available_stock: availableWithIncoming,
  };

  if (reserved > 0) summary.reserved_stock = reserved;
  if (incoming > 0) {
    summary.incoming_stock = incoming;
    summary.incoming_delivery_date = inv?.incoming_delivery_date || null;
  }
  if (netOnHand < safety) {
    summary.below_safety_stock = true;
    summary.safety_stock = safety;
  }

  if (includeFullSpecs) {
    summary.safety_stock = safety;
    summary.supplier_lead_time_days = Number(inv?.supplier_lead_time ?? 3);
    summary.minimum_order_quantity = Number(inv?.minimum_order_quantity ?? 1);
    if (inv?.expiry_date) {
      summary.expiry_date = inv.expiry_date;
      summary.days_until_expiry = daysUntilExpiry;
    }
  }

  return summary;
}

export const getInventoryTool = tool(
  async ({ shopId, productNames, filter, expiringWithinDays, includeDetails, limit }) => {
    try {
      const resolvedShopId = await resolveShopId(shopId);
      const maxRows = Math.min(limit || 10, 20);
      let products = [];
      let queryBreakdown = null;

      // 1. If specific product names/keywords were requested (supports single or multiple!)
      if (productNames && productNames.length > 0) {
        if (productNames.length === 1) {
          const single = await findMatchingProducts({
            shopId: resolvedShopId,
            query: productNames[0],
            limit: maxRows,
          });
          products = single.products;
        } else {
          const multi = await findMultipleProducts({
            shopId: resolvedShopId,
            queries: productNames,
          });
          products = multi.products;
          queryBreakdown = multi.perQueryResults;
        }

        if (products.length === 0) {
          return JSON.stringify({
            found: 0,
            message: `No products matched: ${productNames.join(", ")}.`,
            records: [],
          });
        }
      } else {
        // 2. Otherwise retrieve catalog for store-wide inventory filtering
        products = await Product.find(resolvedShopId ? { shop_id: resolvedShopId } : {})
          .sort({ product_name: 1 })
          .lean();
      }

      const invDocs = await Inventory.find({
        product_id: { $in: products.map((p) => p._id) },
      }).lean();
      const invByPid = new Map(invDocs.map((i) => [i.product_id.toString(), i]));

      const activeFilter = filter || "all";
      const showSpecs = Boolean(includeDetails) || activeFilter !== "all";
      let records = products.map((p) =>
        formatInventoryRecord(p, invByPid.get(p._id.toString()), showSpecs)
      );

      // 3. Apply requested filter mode
      const expiryLimit = expiringWithinDays ?? 7;

      if (activeFilter === "low_stock" || activeFilter === "insufficient") {
        records = records
          .filter((r) => r.below_safety_stock || r.current_stock <= 10)
          .sort((a, b) => a.available_stock - b.available_stock);
      } else if (activeFilter === "incoming") {
        records = records.filter((r) => (r.incoming_stock || 0) > 0);
      } else if (activeFilter === "expiring") {
        records = records
          .filter((r) => r.days_until_expiry !== undefined && r.days_until_expiry <= expiryLimit)
          .sort((a, b) => a.days_until_expiry - b.days_until_expiry);
      }

      return JSON.stringify({
        filter_applied: activeFilter,
        total_matching: records.length,
        query_breakdown: queryBreakdown || undefined,
        records: records.slice(0, maxRows),
      });
    } catch (error) {
      console.error("[get_inventory] error:", error);
      return JSON.stringify({ error: "Unable to retrieve inventory information right now." });
    }
  },
  {
    name: "get_inventory",
    description:
      "Retrieve stock and inventory details for one or multiple products (supports partial names like 'milk', 'rice', 'biscuits'), or scan store inventory for low-stock, insufficient stock, incoming deliveries, or products approaching expiry.",
    schema: z.object({
      productNames: z
        .array(z.string())
        .optional()
        .describe("One or more product names/keywords, e.g. ['milk'] or ['milk', 'rice', 'biscuits', 'curd']"),
      filter: z
        .enum(["all", "low_stock", "insufficient", "incoming", "expiring"])
        .optional()
        .describe("Optional inventory filter: low_stock, insufficient, incoming, expiring, or all"),
      expiringWithinDays: z
        .number()
        .optional()
        .describe("When filter is 'expiring', match items expiring within this many days (default 7)"),
      includeDetails: z
        .boolean()
        .optional()
        .describe("Set true only if user specifically asks for safety stock, lead time, MOQ, or expiry"),
      limit: z.number().optional().describe("Max records to return (default 10)"),
    }),
  }
);

export default getInventoryTool;
