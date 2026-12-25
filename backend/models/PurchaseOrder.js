import mongoose from "mongoose";

const purchaseOrderSchema = new mongoose.Schema(
  {
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    product_name: { type: String, required: true, trim: true },
    recommended_quantity: { type: Number, required: true, min: 0 },
    order_quantity: { type: Number, required: true, min: 1 },
    supplier: { type: String, default: "Primary Supermarket Distributor", trim: true },
    order_date: { type: String, required: true }, // YYYY-MM-DD
    expected_delivery_date: { type: String, required: true }, // YYYY-MM-DD
    status: {
      type: String,
      enum: ["recommended", "ordered", "received", "cancelled"],
      default: "ordered",
    },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

export default mongoose.model("PurchaseOrder", purchaseOrderSchema);
