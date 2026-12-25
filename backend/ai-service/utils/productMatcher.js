/**
 * Intelligent Product Search Helper (backend/ai-service/utils/productMatcher.js)
 *
 * Why this helper exists:
 * Users rarely type the exact MongoDB product name (e.g., they say "milk"
 * instead of "Milk 1L", or "biscuit" instead of "Biscuits 200g"). Every AI tool
 * needs consistent, shop-scoped partial and keyword matching so the agent finds
 * relevant products reliably without hitting MongoDB with raw LLM queries.
 */
import { AsyncLocalStorage } from "async_hooks";
import mongoose from "mongoose";
import Product from "../../models/Product.js";
import Shop from "../../models/Shop.js";

/**
 * Request-scoped store context so tools automatically enforce the active shop_id
 * without exposing raw MongoDB ObjectIds to the LLM prompt or user replies.
 */
export const shopContextStorage = new AsyncLocalStorage();

/**
 * Resolve a valid shop_id. Checks explicit argument -> AsyncLocalStorage context -> first shop.
 */
export async function resolveShopId(shopId) {
  const ctxShopId = shopContextStorage.getStore()?.shopId;
  if (ctxShopId && mongoose.Types.ObjectId.isValid(ctxShopId)) return ctxShopId;
  if (shopId && mongoose.Types.ObjectId.isValid(shopId)) return String(shopId);
  const firstShop = await Shop.findOne().sort({ created_at: 1 }).lean();
  return firstShop?._id?.toString() || null;
}

/**
 * Escape special regex characters so user text like "500g (pack)" never crashes MongoDB $regex.
 */
function escapeRegex(text) {
  return String(text || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Compute a simple similarity/relevance score between a user search term and a product.
 * Handles exact matches, prefix matches, plural/singular variations (e.g., biscuit -> biscuits),
 * and multi-word keyword overlap.
 */
function scoreMatch(queryLower, product) {
  const nameLower = (product.product_name || "").toLowerCase();
  const catLower = (product.category || "").toLowerCase();

  if (nameLower === queryLower) return 100;
  // Whole-word match (e.g. "milk" matches "Milk 1L" & "Milk 500ml" much stronger than "Buttermilk")
  const escapedQ = escapeRegex(queryLower);
  const wholeWordRegex = new RegExp(`\\b${escapedQ}\\b`, "i");
  if (nameLower.startsWith(queryLower) && wholeWordRegex.test(nameLower)) return 92;
  if (wholeWordRegex.test(nameLower)) return 85;
  if (nameLower.startsWith(queryLower)) return 75;
  if (nameLower.includes(queryLower)) return 55;

  // Token-based matching (handles "milk 1l", "dairy milk", "biscuit", etc.)
  const tokens = queryLower
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) return 0;

  let matchedTokens = 0;
  for (const token of tokens) {
    const stem = token.endsWith("s") && token.length > 3 ? token.slice(0, -1) : token;
    if (nameLower.includes(token) || nameLower.includes(stem) || catLower.includes(token)) {
      matchedTokens += 1;
    }
  }

  if (matchedTokens === tokens.length) return 60;
  if (matchedTokens > 0) return 30 + matchedTokens * 10;
  return 0;
}

/**
 * Find matching products in MongoDB for a natural-language query or category.
 * Returns { products, isAmbiguous, exactMatch } so tools can decide whether
 * to return full details or highlight multiple matching options.
 */
export async function findMatchingProducts({ shopId = null, query = "", category = "", limit = 20 }) {
  const resolvedShopId = await resolveShopId(shopId);
  const baseFilter = resolvedShopId ? { shop_id: resolvedShopId } : {};

  if (category && category.trim()) {
    baseFilter.category = { $regex: escapeRegex(category.trim()), $options: "i" };
  }

  const allCandidates = await Product.find(baseFilter).sort({ product_name: 1 }).lean();
  const cleanQuery = (query || "").trim().toLowerCase();

  if (!cleanQuery) {
    return {
      shopId: resolvedShopId,
      products: allCandidates.slice(0, limit),
      exactMatch: false,
      isAmbiguous: false,
    };
  }

  // Score every candidate so partial & plural keywords match accurately
  let scored = allCandidates
    .map((p) => ({ product: p, score: scoreMatch(cleanQuery, p) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.product.product_name.localeCompare(b.product.product_name));

  // If strong whole-word matches exist (score >= 85), exclude weak substring hits like "Buttermilk" for "milk"
  if (scored.some((s) => s.score >= 85)) {
    scored = scored.filter((s) => s.score >= 60);
  }

  const exact = scored.find((s) => s.score === 100);
  const matches = scored.slice(0, limit).map((s) => s.product);

  return {
    shopId: resolvedShopId,
    products: matches,
    exactMatch: Boolean(exact),
    // Ambiguous when no exact match and more than 1 product shares the keyword (e.g., "Milk 1L" & "Milk 500ml")
    isAmbiguous: !exact && matches.length > 1,
  };
}

/**
 * Resolve an array or comma-separated string of product queries (e.g., ["milk", "rice", "biscuits"]).
 */
export async function findMultipleProducts({ shopId = null, queries = [] }) {
  const list = Array.isArray(queries)
    ? queries
    : String(queries || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

  const byId = new Map();
  const perQueryResults = [];

  for (const q of list) {
    const res = await findMatchingProducts({ shopId, query: q, limit: 5 });
    perQueryResults.push({
      query: q,
      matched_names: res.products.map((p) => p.product_name),
      count: res.products.length,
    });
    for (const p of res.products) {
      byId.set(p._id.toString(), p);
    }
  }

  return {
    products: Array.from(byId.values()),
    perQueryResults,
  };
}
