"""
Automatic calendar, weather fallback, and lag/rolling feature engineering
aligned with the training conventions of supermarket_sales.csv and lgbm.pkl.
"""
from datetime import date, datetime
from typing import Dict, List, Optional, Tuple
import numpy as np

DAY_NAMES = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
]

# Monthly mean temperature (°C) derived from dataset/supermarket_sales.csv
MONTHLY_CLIMATOLOGY_TEMP: Dict[int, float] = {
    1: 23.94,
    2: 25.63,
    3: 28.08,
    4: 30.71,
    5: 32.74,
    6: 33.63,
    7: 31.92,
    8: 30.16,
    9: 27.63,
    10: 26.22,
    11: 24.21,
    12: 23.37,
}

# Exact festival dates from dataset (2023-2025) + configured 2026-2027 dates
DEFAULT_FESTIVALS: List[Tuple[str, str]] = [
    # 2023 (from dataset)
    ("2023-01-01", "New Year"),
    ("2023-01-15", "Sankranti"),
    ("2023-03-08", "Holi"),
    ("2023-03-22", "Ugadi"),
    ("2023-04-22", "Eid"),
    ("2023-09-19", "Ganesh Chaturthi"),
    ("2023-10-24", "Dussehra"),
    ("2023-11-12", "Diwali"),
    ("2023-12-25", "Christmas"),
    # 2024 (from dataset)
    ("2024-01-01", "New Year"),
    ("2024-01-15", "Sankranti"),
    ("2024-03-25", "Holi"),
    ("2024-04-09", "Ugadi"),
    ("2024-04-11", "Eid"),
    ("2024-09-07", "Ganesh Chaturthi"),
    ("2024-10-12", "Dussehra"),
    ("2024-11-01", "Diwali"),
    ("2024-12-25", "Christmas"),
    # 2025 (from dataset)
    ("2025-01-01", "New Year"),
    ("2025-01-14", "Sankranti"),
    ("2025-03-14", "Holi"),
    ("2025-03-30", "Ugadi"),
    ("2025-03-31", "Eid"),
    ("2025-08-27", "Ganesh Chaturthi"),
    ("2025-10-02", "Dussehra"),
    ("2025-10-20", "Diwali"),
    ("2025-12-25", "Christmas"),
    # 2026
    ("2026-01-01", "New Year"),
    ("2026-01-14", "Sankranti"),
    ("2026-03-04", "Holi"),
    ("2026-03-19", "Ugadi"),
    ("2026-03-21", "Eid"),
    ("2026-09-14", "Ganesh Chaturthi"),
    ("2026-10-20", "Dussehra"),
    ("2026-11-08", "Diwali"),
    ("2026-12-25", "Christmas"),
    # 2027
    ("2027-01-01", "New Year"),
    ("2027-01-14", "Sankranti"),
    ("2027-03-10", "Eid"),
    ("2027-03-22", "Holi"),
    ("2027-04-07", "Ugadi"),
    ("2027-09-04", "Ganesh Chaturthi"),
    ("2027-10-09", "Dussehra"),
    ("2027-10-29", "Diwali"),
    ("2027-12-25", "Christmas"),
]


def parse_iso_date(date_str: str) -> date:
    return datetime.strptime(date_str[:10], "%Y-%m-%d").date()


def build_festival_index(calendar_overrides: list) -> List[Tuple[date, str]]:
    """Combine configured default festivals with any festival entries stored in MongoDB."""
    by_date: Dict[date, str] = {}
    for d_str, name in DEFAULT_FESTIVALS:
        by_date[parse_iso_date(d_str)] = name

    for entry in calendar_overrides:
        if getattr(entry, "is_festival", 0) == 1 and getattr(entry, "festival_name", ""):
            d_val = parse_iso_date(entry.date)
            by_date[d_val] = entry.festival_name

    return sorted(by_date.items(), key=lambda item: item[0])


def compute_calendar_features(
    target_date: date,
    festivals: List[Tuple[date, str]],
    override_entry: Optional[object] = None,
    event_active: bool = False,
) -> dict:
    """
    Calculate calendar & festival features for a specific forecast date.
    Matches lgbm.pkl training definitions:
      - day_of_week: Monday=0 .. Sunday=6
      - is_weekend: 1 if Saturday (5) or Sunday (6), else 0
      - month: 1..12
      - days_until_festival: signed day offset to nearest festival
      - is_festival: 1 if within [-2, +2] days of a festival (or simulated event)
    """
    dow = target_date.weekday()
    is_weekend = 1 if dow >= 5 else 0
    month = target_date.month

    if event_active:
        return {
            "day_of_week": dow,
            "day_name": DAY_NAMES[dow],
            "is_weekend": is_weekend,
            "month": month,
            "is_festival": 1,
            "festival_name": "Simulated Event",
            "days_until_festival": 0,
        }

    nearest_date: Optional[date] = None
    nearest_name = ""
    best_abs_diff = 999999
    signed_diff = 0

    for fest_date, fest_name in festivals:
        diff = (fest_date - target_date).days
        abs_diff = abs(diff)
        if abs_diff < best_abs_diff:
            best_abs_diff = abs_diff
            signed_diff = diff
            nearest_date = fest_date
            nearest_name = fest_name

    is_festival = 1 if (-2 <= signed_diff <= 2) else 0
    festival_name = nearest_name if (-3 <= signed_diff <= 3 and nearest_date is not None) else ""

    if override_entry is not None and getattr(override_entry, "is_festival", 0) == 1:
        is_festival = 1
        if getattr(override_entry, "festival_name", ""):
            festival_name = override_entry.festival_name
            signed_diff = 0

    return {
        "day_of_week": dow,
        "day_name": DAY_NAMES[dow],
        "is_weekend": is_weekend,
        "month": month,
        "is_festival": is_festival,
        "festival_name": festival_name,
        "days_until_festival": signed_diff,
    }


def resolve_temperature(
    target_date: date,
    future_weather: Dict[str, float],
    temperature_override: Optional[float],
) -> float:
    """Use explicit weather forecast when provided, else monthly dataset climatology."""
    iso = target_date.isoformat()
    if iso in future_weather:
        return float(future_weather[iso])
    if temperature_override is not None:
        return float(temperature_override)
    return MONTHLY_CLIMATOLOGY_TEMP.get(target_date.month, 27.5)


def compute_lag_and_rolling_features(history: List[float]) -> dict:
    """
    Compute sales_lag_1, sales_lag_7, sales_lag_14, sales_lag_30 and
    avg_sales_7, avg_sales_14, avg_sales_30 from chronological daily history
    ending on target_date - 1.
    """
    if not history:
        return {
            "sales_lag_1": 0.0,
            "sales_lag_7": 0.0,
            "sales_lag_14": 0.0,
            "sales_lag_30": 0.0,
            "avg_sales_7": 0.0,
            "avg_sales_14": 0.0,
            "avg_sales_30": 0.0,
        }

    overall_mean = float(np.mean(history))

    def get_lag(k: int) -> float:
        return float(history[-k]) if len(history) >= k else overall_mean

    def get_avg(w: int) -> float:
        window = history[-w:] if len(history) >= w else history
        return round(float(np.mean(window)), 2)

    return {
        "sales_lag_1": get_lag(1),
        "sales_lag_7": get_lag(7),
        "sales_lag_14": get_lag(14),
        "sales_lag_30": get_lag(30),
        "avg_sales_7": get_avg(7),
        "avg_sales_14": get_avg(14),
        "avg_sales_30": get_avg(30),
    }
