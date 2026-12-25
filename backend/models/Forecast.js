import mongoose from "mongoose";

const forecastSchema = new mongoose.Schema(
  {
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    product_name: { type: String, required: true, trim: true },
    forecast_date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    predicted_demand: { type: Number, required: true, min: 0 },
    forecast_horizon: { type: Number, required: true, enum: [1, 7, 14, 30, 90] },
    generated_at: { type: Date, default: Date.now, index: true },
    cutoff_date: { type: String, default: null },
    model_version: { type: String, required: true, default: "lgbm-supermarket-v1" },
    forecast_batch_id: { type: String, required: true, index: true },
    day_of_week: { type: Number },
    is_weekend: { type: Number },
    is_festival: { type: Number },
    festival_name: { type: String, default: "" },
    days_until_festival: { type: Number },
    temperature: { type: Number },
  },
  { timestamps: false }
);

// One forecast record per product per forecast_date per batch; history across batches is preserved
forecastSchema.index({ product_id: 1, forecast_batch_id: 1, forecast_date: 1 }, { unique: true });
forecastSchema.index({ product_id: 1, forecast_horizon: 1, generated_at: -1 });

export default mongoose.model("Forecast", forecastSchema);
