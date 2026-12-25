import mongoose from "mongoose";

const productSchema = new mongoose.Schema(
  {
    shop_id: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true, index: true },
    product_name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true, default: "Groceries", index: true },
    price: { type: Number, required: true, min: 0.01 },
    cost_price: { type: Number, required: true, min: 0, default: 0 },
    description: { type: String, default: "" },
    image: { type: String, default: "" },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

productSchema.index({ shop_id: 1, product_name: 1 }, { unique: true });

export default mongoose.model("Product", productSchema);
