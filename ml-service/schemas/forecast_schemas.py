from typing import Dict, List, Optional
from pydantic import BaseModel, Field, field_validator


class DailyHistoryPoint(BaseModel):
    date: str  # YYYY-MM-DD
    quantity_sold: float = Field(ge=0)


class CalendarPromoEntry(BaseModel):
    date: str  # YYYY-MM-DD
    festival_name: str = ""
    is_festival: int = 0
    promotion_active: int = 0
    discount_percentage: float = 0.0


class ForecastRequest(BaseModel):
    product_name: str = Field(min_length=1)
    category: str = Field(min_length=1)
    price: float = Field(gt=0)
    horizon_days: int = Field(default=7, ge=1, le=90)
    start_date: Optional[str] = None  # YYYY-MM-DD
    promotion_active: bool = False
    discount_percentage: float = Field(default=0.0, ge=0.0, le=100.0)
    event_active: bool = False
    temperature_override: Optional[float] = None
    history: List[DailyHistoryPoint] = Field(default_factory=list)
    calendar_overrides: List[CalendarPromoEntry] = Field(default_factory=list)
    future_weather: Dict[str, float] = Field(default_factory=dict)

    @field_validator("horizon_days")
    @classmethod
    def validate_horizon(cls, v: int) -> int:
        allowed = {1, 7, 14, 30, 90}
        if v not in allowed:
            raise ValueError(f"horizon_days must be one of {sorted(allowed)}")
        return v


class DailyPrediction(BaseModel):
    date: str
    day_of_week: int
    day_name: str
    is_weekend: int
    month: int
    is_festival: int
    festival_name: str
    days_until_festival: int
    temperature: float
    promotion_active: int
    discount_percentage: float
    predicted_demand: float


class ForecastResponse(BaseModel):
    product_name: str
    category: str
    model_version: str
    horizon_days: int
    start_date: str
    expected_demand: float
    avg_daily_demand: float
    peak_daily_demand: float
    daily_forecast: List[DailyPrediction]
    model_metrics: Dict[str, float]
