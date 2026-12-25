import mongoose from "mongoose";

const saleSchema = new mongoose.Schema(
  {
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    product_name: { type: String, required: true, trim: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true }, // YYYY-MM-DD
    quantity_sold: { type: Number, required: true, min: 0 },
    selling_price: { type: Number, required: true, min: 0 },
    discount_percentage: { type: Number, default: 0, min: 0, max: 100 },
    revenue: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["recorded", "confirmed_zero"],
      default: "recorded",
    },
    is_zero_confirmed: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

// Prevent duplicate daily sales records for the same product and date
saleSchema.index({ product_id: 1, date: 1 }, { unique: true });

export default mongoose.model("Sale", saleSchema);
