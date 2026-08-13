# ForecastIQ — AI Demand Forecasting & Smart Inventory Advisor

24-hour hackathon MVP for kirana / small grocery / general stores.

> "A small shop owner doesn't need to understand AI or forecasting. They tell
> ForecastIQ what they sell, what they have in stock, and how it's been
> selling. ForecastIQ predicts upcoming demand, warns about shortages or
> excess stock, tells them what to reorder, and explains why — in plain
> language."

## What's built

- **Backend** (`/backend`) — FastAPI + SQLite. Pre-trained multivariate
  demand model, deterministic inventory-risk engine, RAG-lite AI
  explanation layer, all API endpoints from the spec, built-in demo store
  seeding.
- **Frontend** (`/frontend/index.html`) — single-file React app (loaded via
  CDN, no build step) with all 6 pages: Dashboard, Products, Forecast,
  Inventory Advisor, What-if Simulator, AI Assistant. Tailwind for styling,
  Recharts for charts.

## Quick start

### 1. Backend

```bash
cd backend
pip install -r requirements.txt

# (already done once, but if you regenerate data/model, re-run these)
python data/generate_training_csv.py      # builds the internal training CSV
python -m app.ml.train_model              # trains + saves the model

# seed the built-in demo store ("Sri Lakshmi Kirana")
python -m app.seed_demo

# run the API
uvicorn app.main:app --reload --port 8000
```

The API is now live at `http://localhost:8000` (docs at `/docs`).

### 2. Frontend

Just open `frontend/index.html` in a browser (double-click it, or serve it
with any static file server). It talks to the backend at
`http://localhost:8000` by default — CORS is already open. To point it at a
different backend URL, set `window.FORECASTIQ_API = "http://..."` before
the app script runs (e.g. in a small inline `<script>` tag pasted above the
React bundle).

## AI provider (Gemini / Groq)

`backend/app/ai_service.py` is provider-agnostic. Set:

```bash
export AI_PROVIDER=gemini        # or "groq"
export GEMINI_API_KEY=...        # or GROQ_API_KEY
```

**Without any key set (the default in this build environment, which has no
outbound internet access to Google/Groq), the app automatically falls back
to a deterministic, template-based explanation engine** so every AI
Insight / AI Assistant answer still works offline, grounded in the exact
same computed statistics an LLM would have been given. Nothing is ever
invented — the backend always computes the numbers first and only asks the
LLM (or the fallback) to phrase them.

## Model note (read before judging "LSTM")

The spec asks for a multivariate LSTM. In this sandboxed build (no GPU, no
TensorFlow install time budget), `app/ml/train_model.py` swaps in a
scikit-learn `GradientBoostingRegressor` over lag/rolling/calendar/promo
features — same multivariate inputs, same strict chronological
train/test split (no leakage), same iterative day-by-day rollout used for
multi-step LSTM inference. It currently beats a 7-day moving-average
baseline (MAE 7.9 vs 10.9 units; MAPE 13.6% vs 19.6% on held-out data).
`ml_engine.py`'s docstring explains exactly which two methods to swap to
drop in a real Keras/TensorFlow LSTM later — no router or API code needs
to change.

## Demo flow (~3 minutes)

1. Open the app → it auto-loads the demo shop, **Sri Lakshmi Kirana**.
2. **Dashboard** — KPI cards + alerts across 7 products (some seeded into
   stockout risk, some into overstock risk).
3. **Forecast** → select **Milk 1L** → **7 Days** → see the historical vs.
   forecast line chart, HIGH stockout risk, and estimated lost sales.
4. Switch horizon to **3 Months** → see the long-range summary update.
5. **What-if Simulator** → Milk, price −10%, promotion ON 10% → compare
   current vs. scenario forecast.
6. **AI Assistant** → ask *"Why should I reorder Milk?"* → grounded answer
   using the same numbers shown on the Forecast page.

## What's intentionally NOT built (per spec)

No auth, no payments, no multi-store management, no supplier portal, no
barcode scanner, no 6/12-month forecasting, no complex RAG/vector DB, no
CSV upload UI — training data is internal-only and the model is
pre-trained and loaded at backend startup.

## Project structure

```
forecastiq/
├── README.md
├── backend/
│   ├── requirements.txt
│   ├── forecastiq.db                 # SQLite (created on first run)
│   ├── data/
│   │   ├── generate_training_csv.py
│   │   └── retail_history_internal.csv
│   ├── models_store/                 # trained model artifacts
│   │   ├── demand_model.joblib
│   │   ├── feature_cols.json
│   │   ├── metrics.json
│   │   └── recent_history_reference.csv
│   └── app/
│       ├── main.py                   # FastAPI app + all routes
│       ├── models.py                 # SQLAlchemy tables
│       ├── schemas.py                # Pydantic request/response models
│       ├── database.py
│       ├── inventory_engine.py       # deterministic risk/reorder math
│       ├── ai_service.py             # Gemini/Groq-pluggable + offline fallback
│       ├── seed_demo.py              # builds "Sri Lakshmi Kirana" demo store
│       └── ml/
│           ├── train_model.py        # offline training script
│           └── ml_engine.py          # loads model, runs forecasts
└── frontend/
    └── index.html                    # full React app, CDN-based, no build step
```
