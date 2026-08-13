from sqlalchemy import (
    Column, Integer, String, Float, Boolean, ForeignKey, DateTime
)
from sqlalchemy.orm import relationship
from datetime import datetime
from .database import Base


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, nullable=False, index=True)
    email = Column(String, unique=True, nullable=False, index=True)
    password_hash = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    shop = relationship("Shop", back_populates="user", uselist=False, cascade="all, delete-orphan")


class Shop(Base):
    __tablename__ = "shops"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    name = Column(String, nullable=False)
    shop_type = Column(String, default="Kirana")
    location = Column(String, default="")
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="shop")
    products = relationship("Product", back_populates="shop", cascade="all, delete-orphan")


class Product(Base):
    __tablename__ = "products"
    id = Column(Integer, primary_key=True, index=True)
    shop_id = Column(Integer, ForeignKey("shops.id"))
    name = Column(String, nullable=False)
    category = Column(String, default="General")
    selling_price = Column(Float, nullable=False)
    cost_price = Column(Float, nullable=False)
    current_stock = Column(Float, nullable=False)
    minimum_stock = Column(Float, default=0)
    supplier_lead_time_days = Column(Integer, default=3)
    last_lead_time_update = Column(DateTime, default=datetime.utcnow)
    # link to internal training catalogue for feature lookups (may be null for novel products)
    reference_name = Column(String, nullable=True)

    shop = relationship("Shop", back_populates="products")
    sales = relationship("SalesRecord", back_populates="product", cascade="all, delete-orphan")
    sale_transactions = relationship("SaleTransaction", back_populates="product", cascade="all, delete-orphan")
    promotion = relationship("Promotion", back_populates="product", uselist=False, cascade="all, delete-orphan")
    event = relationship("EventInput", back_populates="product", uselist=False, cascade="all, delete-orphan")


class SalesRecord(Base):
    __tablename__ = "sales_history"
    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"))
    week_index = Column(Integer, nullable=False)  # 1 = most recent - N+1 ... simple weekly buckets
    week_label = Column(String, nullable=False)
    units_sold = Column(Float, nullable=False)

    product = relationship("Product", back_populates="sales")


class SaleTransaction(Base):
    """An immutable sale entry used for date-based sales reporting."""
    __tablename__ = "sale_transactions"
    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False, index=True)
    units_sold = Column(Float, nullable=False)
    revenue = Column(Float, nullable=False)
    profit = Column(Float, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)

    product = relationship("Product", back_populates="sale_transactions")


class Promotion(Base):
    __tablename__ = "promotions"
    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"))
    is_active = Column(Boolean, default=False)
    discount_pct = Column(Float, default=0)

    product = relationship("Product", back_populates="promotion")


class EventInput(Base):
    __tablename__ = "events"
    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"))
    event_name = Column(String, default="")
    impact = Column(String, default="Low")  # High / Medium / Low
    is_active = Column(Boolean, default=False)

    product = relationship("Product", back_populates="event")


class ForecastRecord(Base):
    __tablename__ = "forecasts"
    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"))
    horizon_days = Column(Integer, nullable=False)
    expected_demand = Column(Float, nullable=False)
    avg_daily_demand = Column(Float, nullable=False)
    peak_daily_demand = Column(Float, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class RecommendationRecord(Base):
    __tablename__ = "recommendations"
    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"))
    reorder_qty = Column(Float, nullable=False)
    reason = Column(String, default="")
    stockout_risk = Column(String, default="LOW")
    overstock_risk = Column(String, default="LOW")
    created_at = Column(DateTime, default=datetime.utcnow)
