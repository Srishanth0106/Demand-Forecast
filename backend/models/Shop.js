import mongoose from "mongoose";

const shopSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    shop_type: { type: String, default: "Supermarket", trim: true },
    location: { type: String, default: "Local Market", trim: true },
    username: { type: String, default: "owner", trim: true },
    email: { type: String, default: "owner@forecastiq.internal", trim: true },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

export default mongoose.model("Shop", shopSchema);
