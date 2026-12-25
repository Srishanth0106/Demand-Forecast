/**
 * Express Controller for the GenAI Assistant (backend/ai-service/chatController.js)
 *
 * Bridges HTTP requests from the React AI Assistant page (`POST /api/ai/chat`,
 * `GET /api/ai/history`, `DELETE /api/ai/history`) to the LangChain agent and
 * MongoDB conversation memory inside `backend/ai-service/`.
 */
import { runAgentChat } from "./agent.js";
import { clearConversationHistory, loadConversationHistory } from "./memory.js";
import { resolveShopId } from "./utils/productMatcher.js";

export async function chatWithAgent(req, res, next) {
  try {
    const { shop_id, session_id = "default", message } = req.body;
    if (!message || !String(message).trim()) {
      return res.status(400).json({ detail: "Message is required." });
    }

    const result = await runAgentChat({
      shopId: shop_id,
      sessionId: session_id,
      message: String(message).trim(),
    });

    return res.json(result);
  } catch (err) {
    console.error("[AI Chat Error]:", err.message);
    if (err.status === 429 || err.message?.includes("429")) {
      return res.status(429).json({
        detail: "Groq API rate limit reached. Please wait a few seconds and try again.",
      });
    }
    next(err);
  }
}

export async function getChatHistory(req, res, next) {
  try {
    const shopId = await resolveShopId(req.query.shop_id);
    const sessionId = req.query.session_id || "default";
    const messages = await loadConversationHistory(shopId, sessionId, 40);
    return res.json({ shop_id: shopId, session_id: sessionId, messages });
  } catch (err) {
    next(err);
  }
}

export async function clearChatHistory(req, res, next) {
  try {
    const shopId = await resolveShopId(req.query.shop_id || req.body?.shop_id);
    const sessionId = req.query.session_id || req.body?.session_id || "default";
    await clearConversationHistory(shopId, sessionId);
    return res.json({ status: "ok", session_id: sessionId });
  } catch (err) {
    next(err);
  }
}
