/**
 * Conversation Memory Helper (backend/ai-service/memory.js)
 *
 * Why this helper exists:
 * LangChain agents are stateless between HTTP requests unless we pass prior
 * messages back into `agent.invoke({ messages })`. Saving and loading messages
 * in MongoDB (`ChatHistory`) allows follow-up questions like:
 *   User: "Show me the inventory of milk."
 *   User: "What about its demand next week?"  <-- resolves "its" to milk!
 */
import ChatHistory from "../models/ChatHistory.js";
import { resolveShopId } from "./utils/productMatcher.js";

/**
 * Load recent conversation messages for a (shopId, sessionId) pair.
 * Returns LangChain-compatible `{ role, content }` message objects.
 */
export async function loadConversationHistory(shopId, sessionId, limit = 12) {
  if (!sessionId) return [];
  const resolvedShopId = await resolveShopId(shopId);
  if (!resolvedShopId) return [];

  const doc = await ChatHistory.findOne({
    shop_id: resolvedShopId,
    session_id: sessionId,
  }).lean();

  if (!doc || !doc.messages?.length) return [];

  return doc.messages.slice(-limit).map((m) => ({
    role: m.role,
    content: m.content,
  }));
}

/**
 * Append the latest user message and assistant reply to MongoDB `ChatHistory`.
 * Keeps the most recent 40 messages per session to avoid unbounded document growth.
 */
export async function saveConversationTurn(shopId, sessionId, userMessage, assistantMessage) {
  if (!sessionId) return;
  const resolvedShopId = await resolveShopId(shopId);
  if (!resolvedShopId) return;

  const now = new Date();
  await ChatHistory.findOneAndUpdate(
    { shop_id: resolvedShopId, session_id: sessionId },
    {
      $push: {
        messages: {
          $each: [
            { role: "user", content: userMessage, timestamp: now },
            { role: "assistant", content: assistantMessage, timestamp: now },
          ],
          $slice: -40,
        },
      },
    },
    { upsert: true, new: true }
  );
}

/**
 * Clear stored messages for a session (used when starting a fresh conversation).
 */
export async function clearConversationHistory(shopId, sessionId) {
  if (!sessionId) return;
  const resolvedShopId = await resolveShopId(shopId);
  if (!resolvedShopId) return;

  await ChatHistory.deleteOne({
    shop_id: resolvedShopId,
    session_id: sessionId,
  });
}
