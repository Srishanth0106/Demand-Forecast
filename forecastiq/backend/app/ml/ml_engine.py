"""
ForecastIQ Forecast Engine.

Loads the model artifacts produced by train_model.py and turns a
product's recent sales + promo/event context into a day-by-day demand
forecast for a requested horizon (7 / 14 / 30 / 90 days).

SWAP-IN NOTE (see train_model.py docstring): this engine calls
`self.model.predict(X)` on a feature matrix built from lags + calendar +
promo/event signals. Recurrent/multi-step forecasting works by rolling the
prediction forward one day at a time and feeding it back in as a new lag —
exactly the loop you'd use to do multi-step inference with a trained Keras
LSTM. Swapping GradientBoostingRegressor for a saved `.h5`/`.keras` LSTM
only requires changing `_load_model` and `_predict_one_step`; everything
else (routers, inventory engine, RAG context) is unaffected.
"""
import json
import joblib
import numpy as np
import pandas as pd
from pathlib import Path
from datetime import date, timedelta

BASE_DIR = Path(__file__).resolve().parent.parent.parent  # backend/
MODEL_DIR = BASE_DIR / "models_store"

LAGS = [1, 2, 3, 7, 14]
ROLL_WINDOWS = [7, 14]


class ForecastEngine:
    def __init__(self):
        self.model = joblib.load(MODEL_DIR / "demand_model.joblib")
        with open(MODEL_DIR / "feature_cols.json") as f:
            self.feature_cols = json.load(f)
        with open(MODEL_DIR / "metrics.json") as f:
            self.metrics = json.load(f)
        self.reference = pd.read_csv(MODEL_DIR / "recent_history_reference.csv")

    def _reference_series(self, reference_name: str | None) -> list[float]:
        """Fallback daily-demand series for products matched to the internal
        training catalogue, used to warm up lag features."""
        if reference_name and reference_name in self.reference["product_name"].values:
            sub = self.reference[self.reference["product_name"] == reference_name]
            return sub.sort_values("date")["units_sold"].tolist()
        return []

    def _weekly_to_daily_series(self, weekly_units: list[float]) -> list[float]:
        """Spread user-entered weekly totals into a daily series (even split)
        so we can build lag/rolling features. Most recent week last."""
        daily = []
        for wk in weekly_units:
            per_day = wk / 7.0
            daily.extend([per_day] * 7)
        return daily

    def _build_history(self, weekly_units: list[float], reference_name: str | None) -> list[float]:
        history = self._weekly_to_daily_series(weekly_units)
        if len(history) < 21:  # need enough for lag_14 + roll_14
            ref = self._reference_series(reference_name)
            pad_needed = 30 - len(history)
            if ref:
                history = ref[-pad_needed:] + history
            elif history:
                history = [history[0]] * pad_needed + history
            else:
                history = [10.0] * 30  # ultimate fallback
        return history

    def _make_feature_row(self, history: list[float], next_date: date,
                           price: float, promotion: int, discount_pct: float,
                           event_flag: int) -> pd.DataFrame:
        row = {}
        for lag in LAGS:
            row[f"lag_{lag}"] = history[-lag] if len(history) >= lag else np.mean(history)
        for w in ROLL_WINDOWS:
            window_vals = history[-w:] if len(history) >= w else history
            row[f"roll_mean_{w}"] = float(np.mean(window_vals))
            row[f"roll_std_{w}"] = float(np.std(window_vals)) if len(window_vals) > 1 else 0.0
        row["dow"] = next_date.weekday()
        row["is_weekend"] = 1 if next_date.weekday() >= 5 else 0
        row["promotion"] = promotion
        row["discount_pct"] = discount_pct
        row["event_flag"] = event_flag
        row["price"] = price
        return pd.DataFrame([row])[self.feature_cols]

    def forecast(self, weekly_sales: list[float], horizon_days: int, price: float,
                 promotion_active: bool = False, discount_pct: float = 0,
                 event_active: bool = False, reference_name: str | None = None) -> dict:
        history = self._build_history(weekly_sales, reference_name)
        start = date.today()
        daily_forecast = []
        promo_flag = 1 if promotion_active else 0
        event_flag = 1 if event_active else 0

        for i in range(horizon_days):
            next_date = start + timedelta(days=i + 1)
            X = self._make_feature_row(history, next_date, price, promo_flag, discount_pct, event_flag)
            pred = float(self.model.predict(X)[0])
            pred = max(0.0, pred)
            daily_forecast.append({"date": next_date.isoformat(), "predicted_units": round(pred, 1)})
            history.append(pred)

        values = [d["predicted_units"] for d in daily_forecast]
        # historical series for charting: last 30 actual/blended days
        hist_for_chart = history[:-horizon_days][-30:]
        hist_dates = [(start - timedelta(days=len(hist_for_chart) - i)).isoformat()
                      for i in range(len(hist_for_chart))]

        return {
            "horizon_days": horizon_days,
            "daily_forecast": daily_forecast,
            "expected_demand": round(sum(values), 1),
            "avg_daily_demand": round(float(np.mean(values)), 1),
            "peak_daily_demand": round(float(np.max(values)), 1),
            "historical": [
                {"date": d, "actual_units": round(v, 1)} for d, v in zip(hist_dates, hist_for_chart)
            ],
            "model_metrics": self.metrics["model"],
        }


_engine_singleton: ForecastEngine | None = None


def get_engine() -> ForecastEngine:
    global _engine_singleton
    if _engine_singleton is None:
        _engine_singleton = ForecastEngine()
    return _engine_singleton
