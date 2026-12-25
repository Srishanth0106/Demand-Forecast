import mongoose from "mongoose";

const inventorySchema = new mongoose.Schema(
  {
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, unique: true },
    current_stock: { type: Number, required: true, min: 0, default: 0 },
    reserved_stock: { type: Number, required: true, min: 0, default: 0 },
    incoming_stock: { type: Number, required: true, min: 0, default: 0 },
    incoming_delivery_date: { type: String, default: null }, // YYYY-MM-DD if incoming shipment scheduled
    safety_stock: { type: Number, required: true, min: 0, default: 10 },
    supplier_lead_time: { type: Number, required: true, min: 0, default: 3 },
    minimum_order_quantity: { type: Number, required: true, min: 1, default: 1 },
    expiry_date: { type: String, default: null }, // YYYY-MM-DD optional
    last_updated: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

export default mongoose.model("Inventory", inventorySchema);
