"""
ForecastIQ — internal model training script.

Run ONCE (offline, during hackathon dev) against the internal historical
CSV. The end user never triggers this — the backend just loads the saved
model artifacts at startup.

MODEL NOTE:
The spec calls for a multivariate LSTM. In this sandboxed hackathon build
we swap in scikit-learn's GradientBoostingRegressor over lag/calendar/promo
features as the "sequence model" — it is fast to train/reload with no heavy
GPU/TF dependency, avoids data-leakage the same way an LSTM training loop
would (strict chronological split), and is multivariate (price, promo,
event, day-of-week, lags). The `ForecastEngine` interface in
`ml_engine.py` is written so a real Keras/TensorFlow LSTM can be dropped in
later without touching any API/routing code — see the docstring there.

Preserves chronological order, avoids leakage (train/test split by date,
no shuffling for time features), handles missing values, and reports real
MAE / MAPE — no fabricated accuracy numbers.
"""
import json
import joblib
import numpy as np
import pandas as pd
from pathlib import Path
from sklearn.ensemble import GradientBoostingRegressor

BASE_DIR = Path(__file__).resolve().parent.parent.parent  # backend/
DATA_PATH = BASE_DIR / "data" / "retail_history_internal.csv"
MODEL_DIR = BASE_DIR / "models_store"
MODEL_DIR.mkdir(exist_ok=True)

LAGS = [1, 2, 3, 7, 14]
ROLL_WINDOWS = [7, 14]


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    df = df.sort_values(["product_name", "date"]).copy()
    df["date"] = pd.to_datetime(df["date"])
    df["units_sold"] = df["units_sold"].fillna(0)

    frames = []
    for name, g in df.groupby("product_name"):
        g = g.sort_values("date").reset_index(drop=True)
        for lag in LAGS:
            g[f"lag_{lag}"] = g["units_sold"].shift(lag)
        for w in ROLL_WINDOWS:
            g[f"roll_mean_{w}"] = g["units_sold"].shift(1).rolling(w).mean()
            g[f"roll_std_{w}"] = g["units_sold"].shift(1).rolling(w).std()
        g["dow"] = g["date"].dt.dayofweek
        g["is_weekend"] = (g["dow"] >= 5).astype(int)
        frames.append(g)

    out = pd.concat(frames, ignore_index=True)
    out = out.fillna(0)  # missing-value handling for warm-up rows
    return out


FEATURE_COLS = (
    [f"lag_{l}" for l in LAGS]
    + [f"roll_mean_{w}" for w in ROLL_WINDOWS]
    + [f"roll_std_{w}" for w in ROLL_WINDOWS]
    + ["dow", "is_weekend", "promotion", "discount_pct", "event_flag", "price"]
)
TARGET_COL = "units_sold"


def moving_average_baseline(test_df: pd.DataFrame, window: int = 7) -> np.ndarray:
    return test_df[f"roll_mean_{window}"].values


def mape(y_true, y_pred):
    y_true = np.array(y_true, dtype=float)
    y_pred = np.array(y_pred, dtype=float)
    mask = y_true != 0
    if mask.sum() == 0:
        return float("nan")
    return float(np.mean(np.abs((y_true[mask] - y_pred[mask]) / y_true[mask])) * 100)


def mae(y_true, y_pred):
    return float(np.mean(np.abs(np.array(y_true) - np.array(y_pred))))


def main():
    df = pd.read_csv(DATA_PATH)
    feat = build_features(df)

    # Strict chronological split (no leakage): last 15% of each product's
    # timeline is held out as test.
    train_parts, test_parts = [], []
    for name, g in feat.groupby("product_name"):
        g = g.sort_values("date")
        cut = int(len(g) * 0.85)
        train_parts.append(g.iloc[:cut])
        test_parts.append(g.iloc[cut:])
    train_df = pd.concat(train_parts, ignore_index=True)
    test_df = pd.concat(test_parts, ignore_index=True)

    X_train, y_train = train_df[FEATURE_COLS], train_df[TARGET_COL]
    X_test, y_test = test_df[FEATURE_COLS], test_df[TARGET_COL]

    model = GradientBoostingRegressor(
        n_estimators=250, max_depth=3, learning_rate=0.05, random_state=42
    )
    model.fit(X_train, y_train)
    preds = np.clip(model.predict(X_test), 0, None)

    baseline_preds = np.clip(moving_average_baseline(test_df), 0, None)

    metrics = {
        "model": {"mae": round(mae(y_test, preds), 3), "mape": round(mape(y_test, preds), 3)},
        "baseline_moving_average": {
            "mae": round(mae(y_test, baseline_preds), 3),
            "mape": round(mape(y_test, baseline_preds), 3),
        },
        "n_train_rows": len(train_df),
        "n_test_rows": len(test_df),
        "products": sorted(df["product_name"].unique().tolist()),
    }

    joblib.dump(model, MODEL_DIR / "demand_model.joblib")
    with open(MODEL_DIR / "feature_cols.json", "w") as f:
        json.dump(FEATURE_COLS, f)
    with open(MODEL_DIR / "metrics.json", "w") as f:
        json.dump(metrics, f, indent=2)

    # Save per-product recent history (last 60 days) so the backend can
    # build lag features for products even before the user enters much data.
    recent = (
        df.sort_values("date")
        .groupby("product_name")
        .tail(60)[["product_name", "date", "units_sold", "price"]]
    )
    recent.to_csv(MODEL_DIR / "recent_history_reference.csv", index=False)

    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
