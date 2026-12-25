/**
 * Product Information Tools (backend/ai-service/tools/productTools.js)
 *
 * Why these tools exist:
 * Users often ask about product prices, categories, or partial product names
 * ("Tell me about milk", "Show all dairy products", "Find products containing biscuits").
 *
 * How they interact with MongoDB:
 * Read-only queries against the `Product` collection via `productMatcher.js`,
 * always scoped by `shop_id`.
 *
 * When the agent calls them:
 * LangChain calls `search_products` or `list_categories` whenever the user asks
 * for catalog details, pricing, category listings, or product discovery.
 */
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import Product from "../../models/Product.js";
import {
  findMatchingProducts,
  findMultipleProducts,
  resolveShopId,
} from "../utils/productMatcher.js";

export const searchProductsTool = tool(
  async ({ shopId, query, queries, category, limit }) => {
    try {
      // Handle multi-product queries like ["milk", "rice", "biscuits"]
      if (queries && queries.length > 0) {
        const multi = await findMultipleProducts({ shopId, queries });
        if (multi.products.length === 0) {
          return JSON.stringify({
            found: 0,
            message: `No products matched: ${queries.join(", ")}.`,
            matches: [],
          });
        }
        return JSON.stringify({
          found: multi.products.length,
          query_breakdown: multi.perQueryResults,
          products: multi.products.map((p) => ({
            product_name: p.product_name,
            category: p.category,
            selling_price: p.price,
            cost_price: p.cost_price,
            description: p.description || "",
          })),
        });
      }

      // Single keyword or category search
      const res = await findMatchingProducts({
        shopId,
        query: query || "",
        category: category || "",
        limit: limit || 20,
      });

      if (res.products.length === 0) {
        return JSON.stringify({
          found: 0,
          message: "No matching products were found in the store catalog.",
          products: [],
        });
      }

      return JSON.stringify({
        found: res.products.length,
        is_ambiguous: res.isAmbiguous,
        note: res.isAmbiguous
          ? "Multiple products matched this keyword. Show the matching options clearly or ask the user to clarify if needed."
          : undefined,
        products: res.products.map((p) => ({
          product_name: p.product_name,
          category: p.category,
          selling_price: p.price,
          cost_price: p.cost_price,
          margin_per_unit: Math.round((p.price - p.cost_price) * 100) / 100,
          description: p.description || "",
        })),
      });
    } catch (error) {
      console.error("[search_products] error:", error);
      return JSON.stringify({ error: "Unable to search products right now." });
    }
  },
  {
    name: "search_products",
    description:
      "Search store products by partial name, keyword, category, or multiple product names. Returns prices, cost price, category, and matching product details.",
    schema: z.object({
      query: z.string().optional().describe("Partial product name or keyword, e.g. 'milk' or 'biscuit'"),
      queries: z
        .array(z.string())
        .optional()
        .describe("List of multiple product names/keywords to look up together"),
      category: z.string().optional().describe("Category name, e.g. 'Dairy', 'Snacks', 'Groceries'"),
      limit: z.number().optional().describe("Maximum number of matching products to return (default 20)"),
    }),
  }
);

export const listCategoriesTool = tool(
  async ({ shopId }) => {
    try {
      const resolvedShopId = await resolveShopId(shopId);
      const products = await Product.find(resolvedShopId ? { shop_id: resolvedShopId } : {})
        .select("category")
        .lean();

      const counts = {};
      for (const p of products) {
        const cat = p.category || "Uncategorized";
        counts[cat] = (counts[cat] || 0) + 1;
      }

      return JSON.stringify({
        total_products: products.length,
        categories: Object.entries(counts)
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([category, product_count]) => ({ category, product_count })),
      });
    } catch (error) {
      console.error("[list_categories] error:", error);
      return JSON.stringify({ error: "Unable to list categories right now." });
    }
  },
  {
    name: "list_categories",
    description: "List all product categories in the supermarket along with how many products belong to each category.",
    schema: z.object({}),
  }
);
