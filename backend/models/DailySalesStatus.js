import mongoose from "mongoose";

const dailySalesStatusSchema = new mongoose.Schema(
  {
    shop_id: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true, index: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    status: {
      type: String,
      enum: ["open", "closed", "finalized"],
      default: "open",
    },
    note: { type: String, default: "", trim: true },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

dailySalesStatusSchema.index({ shop_id: 1, date: 1 }, { unique: true });

export default mongoose.model("DailySalesStatus", dailySalesStatusSchema);
