from pydantic import BaseModel
from typing import Optional, List


class ShopCreate(BaseModel):
    name: str
    shop_type: str = "Kirana"
    location: str = ""


class ShopOut(ShopCreate):
    id: int
    class Config:
        from_attributes = True


class ProductCreate(BaseModel):
    shop_id: int
    name: str
    category: str = "General"
    selling_price: float
    cost_price: float
    current_stock: float
    minimum_stock: float = 0
    supplier_lead_time_days: int = 3
    reference_name: Optional[str] = None


class ProductOut(ProductCreate):
    id: int
    class Config:
        from_attributes = True


class SalesWeek(BaseModel):
    week_label: str
    units_sold: float


class SalesHistoryIn(BaseModel):
    product_id: int
    weeks: List[SalesWeek]


class PromotionIn(BaseModel):
    product_id: int
    is_active: bool = False
    discount_pct: float = 0


class EventIn(BaseModel):
    product_id: int
    event_name: str = ""
    impact: str = "Low"
    is_active: bool = False


class ForecastRequest(BaseModel):
    product_id: int
    horizon_days: int = 7  # 7, 14, 30, 90


class SimulateRequest(BaseModel):
    product_id: int
    horizon_days: int = 7
    price_change_pct: float = 0
    promotion_active: bool = False
    promotion_discount_pct: float = 0
    event_active: bool = False
    event_impact: str = "Low"


class ChatRequest(BaseModel):
    shop_id: int
    message: str


class UserRegister(BaseModel):
    username: str
    email: str
    password: str
    shop_name: Optional[str] = "My Kirana Store"
    shop_type: Optional[str] = "Kirana"
    location: Optional[str] = "Local Market"


class UserLogin(BaseModel):
    username: str
    password: str


class UserOut(BaseModel):
    id: int
    username: str
    email: str
    shop_id: Optional[int] = None
    shop_name: Optional[str] = None
    class Config:
        from_attributes = True


class StockUpdateIn(BaseModel):
    product_id: int
    add_stock: Optional[float] = 0.0
    new_stock: Optional[float] = None


class LeadTimeUpdateIn(BaseModel):
    product_id: int
    lead_time_days: int


class PricesUpdateIn(BaseModel):
    product_id: int
    selling_price: Optional[float] = None
    cost_price: Optional[float] = None


class RecordSaleIn(BaseModel):
    product_id: int
    units_sold: float


class ProductUpdateIn(BaseModel):
    product_id: int
    selling_price: Optional[float] = None
    cost_price: Optional[float] = None
    current_stock: Optional[float] = None
    minimum_stock: Optional[float] = None
    supplier_lead_time_days: Optional[int] = None



