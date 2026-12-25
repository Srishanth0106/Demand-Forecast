/**
 * LangChain Agent Orchestrator (backend/ai-service/agent.js)
 *
 * How the agent decides to call tools:
 * `createAgent` binds our 9 read-only tools and `SYSTEM_PROMPT` to the Groq LLM.
 * When a user asks a question, LangChain sends the conversation messages + tool
 * schemas to Groq. The model decides whether to answer directly (e.g., greetings)
 * or emit one or more structured tool calls. LangChain automatically executes
 * those tools, feeds their JSON results back to Groq, and repeats until the
 * LLM has all facts needed to produce a grounded final answer.
 */
import { createAgent } from "langchain";
import llm, { fallbackLlm } from "./llm.js";
import SYSTEM_PROMPT from "./prompt.js";
import { searchProductsTool, listCategoriesTool } from "./tools/productTools.js";
import { getInventoryTool } from "./tools/inventoryTools.js";
import { getSalesAnalysisTool } from "./tools/salesTools.js";
import { getDemandForecastTool } from "./tools/forecastTools.js";
import { getReorderRecommendationsTool } from "./tools/reorderTools.js";
import { getForecastAccuracyTool } from "./tools/accuracyTools.js";
import { runWhatIfAnalysisTool } from "./tools/whatIfTools.js";
import { getTodayDataTool, getStoreSummaryTool } from "./tools/summaryTools.js";
import { loadConversationHistory, saveConversationTurn } from "./memory.js";
import { resolveShopId, shopContextStorage } from "./utils/productMatcher.js";
import { todayIso } from "../utils/dateUtils.js";

export const agentTools = [
  searchProductsTool,
  listCategoriesTool,
  getInventoryTool,
  getSalesAnalysisTool,
  getDemandForecastTool,
  getReorderRecommendationsTool,
  getForecastAccuracyTool,
  runWhatIfAnalysisTool,
  getTodayDataTool,
  getStoreSummaryTool,
];

const agent = createAgent({
  model: llm,
  tools: agentTools,
  systemPrompt: SYSTEM_PROMPT,
});

const fallbackAgent = createAgent({
  model: fallbackLlm,
  tools: agentTools,
  systemPrompt: SYSTEM_PROMPT,
});

/**
 * Extract readable text from the final LangChain message content (handles string
 * or array-of-blocks formats).
 */
function extractFinalText(messages) {
  const last = messages?.[messages.length - 1];
  if (!last) return "";
  if (typeof last.content === "string") return last.content.trim();
  if (Array.isArray(last.content)) {
    return last.content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("\n")
      .trim();
  }
  return String(last.content || "").trim();
}

/**
 * Run a full conversational turn with persistent MongoDB chat history and
 * automatic shop_id scoping.
 */
export async function runAgentChat({ shopId = null, sessionId = null, message }) {
  const resolvedShopId = await resolveShopId(shopId);
  // Keep last 6 messages and trim very long prior replies to stay within Groq TPM limits
  const rawHistory = await loadConversationHistory(resolvedShopId, sessionId, 6);
  const history = rawHistory.map((m) => ({
    role: m.role,
    content: m.content.length > 500 ? `${m.content.slice(0, 500)}...` : m.content,
  }));

  // Pass only today's date in prompt; shopId is injected securely via AsyncLocalStorage
  const runtimeContext = `today=${todayIso()}`;

  const inputMessages = [
    { role: "system", content: runtimeContext },
    ...history,
    { role: "user", content: message },
  ];

  const invokeWithScope = async (targetAgent) =>
    shopContextStorage.run({ shopId: resolvedShopId }, () =>
      targetAgent.invoke({ messages: inputMessages })
    );

  let response;
  try {
    response = await invokeWithScope(agent);
  } catch (err) {
    const isRateLimit = err?.status === 429 || String(err?.message || "").includes("429");
    if (!isRateLimit) throw err;
    // Seamless fallback to secondary Groq model bucket so rapid follow-ups don't fail
    console.warn("[runAgentChat] Primary model rate-limited (429); switching to fallback model.");
    response = await invokeWithScope(fallbackAgent);
  }
  const answer =
    extractFinalText(response.messages) ||
    "I could not generate an answer right now. Please try rephrasing your question.";

  // Collect names of tools invoked during this turn (useful for debugging & transparency)
  const toolsUsed = [];
  for (const msg of response.messages || []) {
    if (Array.isArray(msg.tool_calls)) {
      for (const tc of msg.tool_calls) {
        if (tc?.name && !toolsUsed.includes(tc.name)) toolsUsed.push(tc.name);
      }
    }
  }

  if (sessionId) {
    await saveConversationTurn(resolvedShopId, sessionId, message, answer);
  }

  return {
    answer,
    shop_id: resolvedShopId,
    session_id: sessionId,
    tools_used: toolsUsed,
  };
}

export default agent;
