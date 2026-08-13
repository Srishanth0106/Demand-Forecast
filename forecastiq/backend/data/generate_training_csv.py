"""
Internal script — run ONCE during development to produce the historical
retail training CSV used to pre-train ForecastIQ's forecasting model.
End users never see or upload this file.

Simulates ~2 years of daily sales for a small basket of kirana-store
products, with weekly seasonality, a slow trend, promo bumps, and a
festival/event spike (Diwali-like), plus noise.
"""
import numpy as np
import pandas as pd
from datetime import datetime, timedelta

np.random.seed(42)

PRODUCTS = [
    {"name": "Milk 1L", "category": "Dairy", "base_demand": 40, "price": 60},
    {"name": "Bread", "category": "Bakery", "base_demand": 25, "price": 35},
    {"name": "Coke 750ml", "category": "Beverages", "base_demand": 18, "price": 45},
    {"name": "Biscuits", "category": "Snacks", "base_demand": 22, "price": 20},
    {"name": "Rice 5kg", "category": "Staples", "base_demand": 10, "price": 260},
    {"name": "Cooking Oil 1L", "category": "Staples", "base_demand": 8, "price": 150},
    {"name": "Chocolate", "category": "Snacks", "base_demand": 15, "price": 40},
]

START = datetime(2024, 1, 1)
DAYS = 730  # ~2 years

rows = []
for p in PRODUCTS:
    base = p["base_demand"]
    trend_slope = np.random.uniform(0.0005, 0.003)
    weekday_effect = np.array([1.0, 0.95, 0.95, 1.0, 1.1, 1.35, 1.3])  # Mon..Sun, weekend bump
    for d in range(DAYS):
        date = START + timedelta(days=d)
        dow = date.weekday()

        trend = 1 + trend_slope * d
        weekly = weekday_effect[dow]

        # Monthly-ish seasonality (mild)
        seasonal = 1 + 0.08 * np.sin(2 * np.pi * d / 30)

        # Promotion: random ~8% of days, boosts demand
        promo = 1 if np.random.rand() < 0.08 else 0
        discount_pct = np.random.choice([0, 5, 10, 15, 20]) if promo else 0
        promo_effect = 1 + (discount_pct / 100) * 1.8

        # Festival/event spike window (mimics Diwali-like demand surge)
        event = 0
        event_effect = 1.0
        month, day = date.month, date.day
        if (month == 10 and day >= 20) or (month == 11 and day <= 5):
            event = 1
            event_effect = 1.6
        if month == 8 and 10 <= day <= 15:
            event = 1
            event_effect = 1.25

        noise = np.random.normal(1, 0.12)

        demand = base * trend * weekly * seasonal * promo_effect * event_effect * noise
        demand = max(0, round(demand))

        rows.append({
            "date": date.strftime("%Y-%m-%d"),
            "product_name": p["name"],
            "category": p["category"],
            "price": p["price"],
            "units_sold": demand,
            "promotion": promo,
            "discount_pct": discount_pct,
            "event_flag": event,
            "day_of_week": dow,
        })

df = pd.DataFrame(rows)
out_path = "/home/claude/forecastiq/backend/data/retail_history_internal.csv"
df.to_csv(out_path, index=False)
print(f"Wrote {len(df)} rows to {out_path}")
print(df.groupby('product_name')['units_sold'].agg(['mean', 'std']))
