# ForecastIQ — AI-Powered Supermarket Demand Forecasting & Inventory Optimization

End-to-end supermarket demand forecasting and smart inventory advisor powered by a pre-trained LightGBM pipeline (`lgbm.pkl`), Python FastAPI ML service, Node.js + Express backend, MongoDB, and React.

## Architecture

```
forecastiq/
├── dataset/
│   ├── supermarket_sales.csv       # 131,520 rows, 120 products, 10 categories (2023-2025)
│   └── data_dictionary.txt
├── ml-service/                     # Python FastAPI service (port 8001)
│   ├── models/demand_model.pkl     # Pre-trained scikit-learn + LGBMRegressor pipeline
│   ├── services/
│   │   ├── feature_engineering.py  # Automatic calendar, weekend, festival & lag features
│   │   └── forecasting.py          # Recursive 1/7/14/30/90-day demand forecasting
│   ├── schemas/forecast_schemas.py
│   ├── main.py
│   └── requirements.txt
├── backend/                        # Node.js + Express + Mongoose API (port 8000)
│   ├── config/db.js
│   ├── models/                     # Shop, Product, Sale, Inventory, Forecast, PurchaseOrder, CalendarPromotion
│   ├── controllers/
│   ├── routes/apiRoutes.js
│   ├── services/                   # mlClient, inventoryService, forecastService, aiService
│   ├── utils/seedDataset.js
│   └── server.js
└── frontend/                       # React + Vite + Tailwind + Recharts (port 3000)
```

## Quick Start

1. **Start MongoDB** (`mongodb://127.0.0.1:27017/forecastiq`)
2. **Start Python ML Service**:
   ```bash
   cd ml-service
   pip install -r requirements.txt
   uvicorn main:app --port 8001
   ```
3. **Seed & Start Node.js Backend**:
   ```bash
   cd backend
   npm install
   npm run seed -- --reset
   npm start
   ```
4. **Start React Frontend**:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
Open `http://localhost:3000` in your browser.
