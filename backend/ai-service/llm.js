/**
 * Groq LLM Setup & Chart Explanation Helper (backend/ai-service/llm.js)
 *
 * Initializes the Groq LLM via LangChain.js (`ChatGroq`) using the API key
 * stored in `backend/.env`. Setting `temperature: 0` keeps tool selection and
 * numerical reporting deterministic and accurate.
 */
import path from "path";
import { fileURLToPath } from "url";
import { ChatGroq } from "@langchain/groq";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const llm = new ChatGroq({
  model: process.env.AI_AGENT_MODEL || "openai/gpt-oss-20b",
  temperature: 0,
  maxRetries: 1,
  apiKey: process.env.GROQ_API_KEY,
});

// Secondary Groq model with its own independent TPM bucket if primary hits 429
export const fallbackLlm = new ChatGroq({
  model: process.env.AI_AGENT_FALLBACK_MODEL || "openai/gpt-oss-120b",
  temperature: 0,
  maxRetries: 1,
  apiKey: process.env.GROQ_API_KEY,
});

/**
 * Generate a plain-language 2-3 sentence insight for the Forecast chart using
 * pre-computed backend numbers (never letting the LLM invent metrics).
 */
export async function explainForecastChart(context) {
  const prompt = [
    "You are a supermarket demand forecasting assistant.",
    `Always start by naming the product (${context.product_name}).`,
    "Using ONLY the verified numbers below (never invent any numbers, products, or quantities),",
    "write a simple 2-3 sentence explanation in plain English about expected demand, weekend/festival impact, and stock status.",
    "",
    JSON.stringify(context, null, 2),
  ].join("\n");

  try {
    const res = await llm.invoke(prompt);
    const text = typeof res?.content === "string" ? res.content.trim() : "";
    if (text) return text;
  } catch (err) {
    console.warn("[explainForecastChart] LLM fallback:", err.message);
  }

  // Deterministic fallback if the LLM API is temporarily unreachable
  const parts = [
    `**${context.product_name}** (${context.category}): Expected demand is **${context.expected_demand} units** over the next ${context.forecast_horizon_days} days (avg ${context.avg_daily_demand}/day, peak ${context.peak_daily_demand}/day).`,
    `Available stock is ${context.available_stock} units, indicating **${context.stockout_risk}** stockout risk and **${context.overstock_risk}** overstock risk.`,
  ];
  if (context.recommended_reorder_qty > 0) {
    parts.push(`Recommended reorder: **${context.recommended_reorder_qty} units** (lead time ${context.supplier_lead_time}d).`);
  }
  return parts.join(" ");
}

export default llm;
