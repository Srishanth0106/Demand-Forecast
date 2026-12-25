/**
 * Agent Test Script (backend/ai-service/test.js)
 *
 * Tests the LangChain.js Groq agent with MongoDB connected across:
 * 1. Multi-product partial inventory search
 * 2. Follow-up question using MongoDB conversation history
 * 3. What-if analysis / store summary
 */
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { runAgentChat } from "./agent.js";
import { clearConversationHistory } from "./memory.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

async function runTests() {
  const testSessionId = "cli-test-session";
  try {
    await connectDB();
    await clearConversationHistory(null, testSessionId);

    const questions = [
      "How much stock do we currently have of besan 1kg and milk 1L?",
      "What is the expected demand for milk 1L over the next 7 days?",
      "What happens to milk 1L if supplier delivery takes 5 days instead of 2?",
      "Which products should I reorder right now and why?",
      "Give me today's store summary.",
    ];

    for (const q of questions) {
      console.log("\n=== USER:", q);
      const res = await runAgentChat({ sessionId: testSessionId, message: q });
      console.log("TOOLS USED:", res.tools_used);
      console.log("AI RESPONSE:\n", res.answer);
    }
  } catch (error) {
    console.error("Test Error:", error);
  } finally {
    await clearConversationHistory(null, testSessionId);
    await mongoose.disconnect();
  }
}

runTests();
