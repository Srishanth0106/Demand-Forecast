import mongoose from "mongoose";

const chatMessageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const chatHistorySchema = new mongoose.Schema(
  {
    shop_id: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true, index: true },
    session_id: { type: String, required: true, trim: true },
    messages: { type: [chatMessageSchema], default: [] },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

chatHistorySchema.index({ shop_id: 1, session_id: 1 }, { unique: true });

export default mongoose.model("ChatHistory", chatHistorySchema);
