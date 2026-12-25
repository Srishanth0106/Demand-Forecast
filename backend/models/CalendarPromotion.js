import mongoose from "mongoose";

const calendarPromotionSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    festival_name: { type: String, default: "", trim: true },
    is_festival: { type: Number, enum: [0, 1], default: 0 },
    promotion_active: { type: Number, enum: [0, 1], default: 0 },
    discount_percentage: { type: Number, default: 0, min: 0, max: 100 },
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: "Product", default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

calendarPromotionSchema.index({ date: 1, product_id: 1 }, { unique: true });

export default mongoose.model("CalendarPromotion", calendarPromotionSchema);
