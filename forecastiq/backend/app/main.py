from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import and_, func
from typing import List

import hashlib
import unicodedata
from datetime import datetime, timedelta

from . import models, schemas
from .database import engine, get_db, Base, SessionLocal
from .ml.ml_engine import get_engine
from . import inventory_engine as inv
from . import ai_service

Base.metadata.create_all(bind=engine)

app = FastAPI(title="ForecastIQ API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------- helpers ----------

def _hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def _normalise_product_name(name: str) -> str:
    """Create a comparison key that ignores case, spacing, and punctuation."""
    return "".join(
        char for char in unicodedata.normalize("NFKC", name).casefold()
        if char.isalnum()
    )


def _backfill_legacy_sales() -> None:
    """Make the pre-existing weekly sales visible in the date-based report once."""
    db = SessionLocal()
    try:
        records = db.query(models.SalesRecord).all()
        product_ids_with_transactions = {
            product_id for (product_id,) in db.query(models.SaleTransaction.product_id).distinct()
        }
        now = datetime.utcnow().replace(hour=12, minute=0, second=0, microsecond=0)
        for record in records:
            # A product with a transaction has already begun using the new ledger.
            if record.product_id in product_ids_with_transactions:
                continue
            product = db.query(models.Product).filter(models.Product.id == record.product_id).first()
            if not product or record.units_sold <= 0:
                continue
            sale_date = now - timedelta(days=max(0, 4 - record.week_index) * 7)
            revenue = round(record.units_sold * product.selling_price, 2)
            profit = round(record.units_sold * (product.selling_price - product.cost_price), 2)
            db.add(models.SaleTransaction(
                product_id=record.product_id,
                units_sold=record.units_sold,
                revenue=revenue,
                profit=profit,
                created_at=sale_date,
            ))
        db.commit()
    finally:
        db.close()


_backfill_legacy_sales()


def _check_and_update_lead_time(p: models.Product, db: Session):
    if not p.last_lead_time_update:
        p.last_lead_time_update = datetime.utcnow()
        db.commit()
        return

    now = datetime.utcnow()
    elapsed_days = (now - p.last_lead_time_update).days
    if elapsed_days >= 1:
        p.supplier_lead_time_days = max(1, p.supplier_lead_time_days - elapsed_days)
        p.last_lead_time_update = now
        db.commit()
        db.refresh(p)


def _get_product_or_404(db: Session, product_id: int) -> models.Product:
    p = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not p:
        raise HTTPException(404, "Product not found")
    _check_and_update_lead_time(p, db)
    return p


def _weekly_sales_list(db: Session, product_id: int) -> list[float]:
    rows = (
        db.query(models.SalesRecord)
        .filter(models.SalesRecord.product_id == product_id)
        .order_by(models.SalesRecord.week_index.asc())
        .all()
    )
    return [r.units_sold for r in rows]


def _run_forecast(db: Session, product: models.Product, horizon_days: int,
                   price_override: float | None = None,
                   promo_override: bool | None = None,
                   discount_override: float | None = None,
                   event_override: bool | None = None) -> dict:
    weekly = _weekly_sales_list(db, product.id)
    promo = db.query(models.Promotion).filter(models.Promotion.product_id == product.id).first()
    event = db.query(models.EventInput).filter(models.EventInput.product_id == product.id).first()

    price = price_override if price_override is not None else product.selling_price
    promo_active = promo_override if promo_override is not None else bool(promo and promo.is_active)
    discount = discount_override if discount_override is not None else (promo.discount_pct if promo else 0)
    event_active = event_override if event_override is not None else bool(event and event.is_active)

    engine = get_engine()
    return engine.forecast(
        weekly_sales=weekly, horizon_days=horizon_days, price=price,
        promotion_active=promo_active, discount_pct=discount,
        event_active=event_active, reference_name=product.reference_name,
    )


# ---------- authentication ----------

@app.post("/api/auth/register", response_model=schemas.UserOut)
def register(payload: schemas.UserRegister, db: Session = Depends(get_db)):
    existing_user = db.query(models.User).filter(
        (models.User.username == payload.username) | (models.User.email == payload.email)
    ).first()
    if existing_user:
        raise HTTPException(400, "Username or Email already registered")

    user = models.User(
        username=payload.username,
        email=payload.email,
        password_hash=_hash_password(payload.password)
    )
    db.add(user); db.commit(); db.refresh(user)

    # Create associated shop for this registered user
    shop = models.Shop(
        user_id=user.id,
        name=payload.shop_name or f"{payload.username}'s Store",
        shop_type=payload.shop_type or "Kirana",
        location=payload.location or "Local Market"
    )
    db.add(shop); db.commit(); db.refresh(shop)

    # Seed default products for user's new shop
    initial_products = [
        ("Milk 1L", "Dairy", 60.0, 45.0, 35.0, 20.0, 2),
        ("Bread", "Bakery", 35.0, 25.0, 25.0, 15.0, 1),
        ("Coke 750ml", "Beverages", 45.0, 32.0, 40.0, 15.0, 3),
        ("Rice 5kg", "Staples", 320.0, 260.0, 15.0, 10.0, 4),
        ("Cooking Oil 1L", "Grocery", 140.0, 115.0, 20.0, 10.0, 3),
    ]
    for p_name, cat, sp, cp, stock, min_s, lead in initial_products:
        p = models.Product(
            shop_id=shop.id, name=p_name, category=cat, selling_price=sp,
            cost_price=cp, current_stock=stock, minimum_stock=min_s,
            supplier_lead_time_days=lead, last_lead_time_update=datetime.utcnow()
        )
        db.add(p); db.commit(); db.refresh(p)
        db.add(models.Promotion(product_id=p.id, is_active=False, discount_pct=0))
        db.add(models.EventInput(product_id=p.id, event_name="", impact="Low", is_active=False))
        for wk_idx, (lbl, units) in enumerate([("Week 1", 200), ("Week 2", 215), ("Week 3", 220), ("Week 4", 235)], start=1):
            db.add(models.SalesRecord(product_id=p.id, week_index=wk_idx, week_label=lbl, units_sold=units))
        db.commit()

    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "shop_id": shop.id,
        "shop_name": shop.name
    }


@app.post("/api/auth/login", response_model=schemas.UserOut)
def login(payload: schemas.UserLogin, db: Session = Depends(get_db)):
    pwd_hash = _hash_password(payload.password)
    user = db.query(models.User).filter(
        (models.User.username == payload.username) & (models.User.password_hash == pwd_hash)
    ).first()
    if not user:
        raise HTTPException(401, "Invalid username or password")

    shop = db.query(models.Shop).filter(models.Shop.user_id == user.id).first()
    shop_id = shop.id if shop else 1
    shop_name = shop.name if shop else "Demo Store"

    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "shop_id": shop_id,
        "shop_name": shop_name
    }


@app.post("/api/products/lead-time")
def update_lead_time(payload: schemas.LeadTimeUpdateIn, db: Session = Depends(get_db)):
    p = _get_product_or_404(db, payload.product_id)
    p.supplier_lead_time_days = max(1, int(payload.lead_time_days))
    p.last_lead_time_update = datetime.utcnow()
    db.commit()
    db.refresh(p)
    return {"status": "ok", "product_id": p.id, "name": p.name, "supplier_lead_time_days": p.supplier_lead_time_days}


# ---------- shop ----------

@app.post("/api/shop", response_model=schemas.ShopOut)
def create_shop(shop: schemas.ShopCreate, db: Session = Depends(get_db)):
    obj = models.Shop(**shop.model_dump())
    db.add(obj); db.commit(); db.refresh(obj)
    return obj


@app.get("/api/shop/{shop_id}", response_model=schemas.ShopOut)
def get_shop(shop_id: int, db: Session = Depends(get_db)):
    obj = db.query(models.Shop).filter(models.Shop.id == shop_id).first()
    if not obj:
        raise HTTPException(404, "Shop not found")
    return obj


@app.get("/api/shops", response_model=List[schemas.ShopOut])
def list_shops(db: Session = Depends(get_db)):
    return db.query(models.Shop).all()


# ---------- products ----------

@app.post("/api/products", response_model=schemas.ProductOut)
def create_product(product: schemas.ProductCreate, db: Session = Depends(get_db)):
    cleaned_name = product.name.strip()
    product_key = _normalise_product_name(cleaned_name)
    if not product_key:
        raise HTTPException(422, "Product name must contain at least one letter or number")

    existing_products = (
        db.query(models.Product)
        .filter(models.Product.shop_id == product.shop_id)
        .all()
    )
    duplicate = next(
        (item for item in existing_products if _normalise_product_name(item.name) == product_key),
        None,
    )
    if duplicate:
        raise HTTPException(
            409,
            f"Product already exists as '{duplicate.name}'. Product names ignore capitalization and spaces.",
        )

    product_data = product.model_dump()
    product_data["name"] = cleaned_name
    obj = models.Product(**product_data)
    db.add(obj); db.commit(); db.refresh(obj)
    db.add(models.Promotion(product_id=obj.id, is_active=False, discount_pct=0))
    db.add(models.EventInput(product_id=obj.id, event_name="", impact="Low", is_active=False))
    db.commit()
    return obj


@app.get("/api/products", response_model=List[schemas.ProductOut])
def list_products(shop_id: int, db: Session = Depends(get_db)):
    return db.query(models.Product).filter(models.Product.shop_id == shop_id).all()


# ---------- sales history ----------

@app.post("/api/sales")
def set_sales_history(payload: schemas.SalesHistoryIn, db: Session = Depends(get_db)):
    _get_product_or_404(db, payload.product_id)
    db.query(models.SalesRecord).filter(models.SalesRecord.product_id == payload.product_id).delete()
    for i, wk in enumerate(payload.weeks, start=1):
        db.add(models.SalesRecord(product_id=payload.product_id, week_index=i,
                                   week_label=wk.week_label, units_sold=wk.units_sold))
    db.commit()
    return {"status": "ok", "weeks_saved": len(payload.weeks)}


@app.get("/api/sales/{product_id}")
def get_sales_history(product_id: int, db: Session = Depends(get_db)):
    rows = (db.query(models.SalesRecord)
            .filter(models.SalesRecord.product_id == product_id)
            .order_by(models.SalesRecord.week_index.asc()).all())
    return [{"week_label": r.week_label, "units_sold": r.units_sold} for r in rows]


# ---------- promotions / events ----------

@app.post("/api/promotion")
def set_promotion(payload: schemas.PromotionIn, db: Session = Depends(get_db)):
    promo = db.query(models.Promotion).filter(models.Promotion.product_id == payload.product_id).first()
    if not promo:
        promo = models.Promotion(product_id=payload.product_id)
        db.add(promo)
    promo.is_active = payload.is_active
    promo.discount_pct = payload.discount_pct
    db.commit()
    return {"status": "ok"}


@app.post("/api/event")
def set_event(payload: schemas.EventIn, db: Session = Depends(get_db)):
    event = db.query(models.EventInput).filter(models.EventInput.product_id == payload.product_id).first()
    if not event:
        event = models.EventInput(product_id=payload.product_id)
        db.add(event)
    event.event_name = payload.event_name
    event.impact = payload.impact
    event.is_active = payload.is_active
    db.commit()
    return {"status": "ok"}


# ---------- forecast ----------

@app.post("/api/forecast")
def forecast(payload: schemas.ForecastRequest, db: Session = Depends(get_db)):
    product = _get_product_or_404(db, payload.product_id)
    result = _run_forecast(db, product, payload.horizon_days)

    rec = models.ForecastRecord(
        product_id=product.id, horizon_days=payload.horizon_days,
        expected_demand=result["expected_demand"],
        avg_daily_demand=result["avg_daily_demand"],
        peak_daily_demand=result["peak_daily_demand"],
    )
    db.add(rec); db.commit()

    analysis = inv.full_inventory_analysis(product, result)

    if analysis["reorder"]["recommended_reorder_qty"] > 0 or analysis["stockout_risk"] != "LOW":
        db.add(models.RecommendationRecord(
            product_id=product.id,
            reorder_qty=analysis["reorder"]["recommended_reorder_qty"],
            reason=analysis["reorder"]["reason"],
            stockout_risk=analysis["stockout_risk"],
            overstock_risk=analysis["overstock_risk"],
        ))
        db.commit()

    weekly = _weekly_sales_list(db, product.id)
    context = ai_service.build_product_context(
        product, result, analysis,
        promotion=db.query(models.Promotion).filter(models.Promotion.product_id == product.id).first(),
        event=db.query(models.EventInput).filter(models.EventInput.product_id == product.id).first(),
        weekly_sales=weekly,
    )
    ai_insight = ai_service.explain_chart(context)

    return {
        "product": {"id": product.id, "name": product.name},
        "forecast": result,
        "analysis": analysis,
        "ai_insight": ai_insight,
    }


@app.get("/api/forecast/{product_id}")
def get_latest_forecast(product_id: int, horizon_days: int = 7, db: Session = Depends(get_db)):
    product = _get_product_or_404(db, product_id)
    result = _run_forecast(db, product, horizon_days)
    analysis = inv.full_inventory_analysis(product, result)
    return {"forecast": result, "analysis": analysis}


# ---------- stock management & sales recording ----------

@app.post("/api/products/stock")
def update_product_stock(payload: schemas.StockUpdateIn, db: Session = Depends(get_db)):
    p = _get_product_or_404(db, payload.product_id)
    if payload.new_stock is not None:
        p.current_stock = max(0.0, float(payload.new_stock))
    else:
        p.current_stock = max(0.0, float(p.current_stock + (payload.add_stock or 0.0)))
    db.commit()
    db.refresh(p)
    return {"status": "ok", "product_id": p.id, "name": p.name, "current_stock": p.current_stock}


@app.post("/api/products/sell")
def record_product_sale(payload: schemas.RecordSaleIn, db: Session = Depends(get_db)):
    p = _get_product_or_404(db, payload.product_id)
    units = float(payload.units_sold)
    if units <= 0:
        raise HTTPException(400, "Units sold must be greater than 0")
    if p.current_stock < units:
        raise HTTPException(400, f"Cannot sell {units} units. Current stock is only {p.current_stock} units.")

    # Decrement stock
    p.current_stock = round(p.current_stock - units, 2)

    # Update recent week's sales history
    recent_sales = (
        db.query(models.SalesRecord)
        .filter(models.SalesRecord.product_id == p.id)
        .order_by(models.SalesRecord.week_index.desc())
        .first()
    )
    if recent_sales:
        recent_sales.units_sold = round(recent_sales.units_sold + units, 2)
    else:
        db.add(models.SalesRecord(product_id=p.id, week_index=4, week_label="Week 4", units_sold=units))

    revenue = round(units * p.selling_price, 2)
    profit = round(units * (p.selling_price - p.cost_price), 2)
    db.add(models.SaleTransaction(
        product_id=p.id, units_sold=units, revenue=revenue, profit=profit
    ))
    db.commit()
    db.refresh(p)
    return {
        "status": "ok",
        "product_id": p.id,
        "name": p.name,
        "units_sold": units,
        "revenue_earned": revenue,
        "current_stock": p.current_stock
    }


@app.get("/api/sales-report")
def sales_summary(
    shop_id: int,
    range: str = "month",
    start_date: str | None = None,
    end_date: str | None = None,
    search: str = "",
    category: str = "",
    db: Session = Depends(get_db),
):
    """Return product-level sale totals, filtering transactions at the database."""
    now = datetime.utcnow()
    start = None
    end = None
    if range == "today":
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    elif range == "week":
        start = (now - timedelta(days=6)).replace(hour=0, minute=0, second=0, microsecond=0)
    elif range == "month":
        start = (now - timedelta(days=29)).replace(hour=0, minute=0, second=0, microsecond=0)
    elif range == "custom":
        try:
            start = datetime.fromisoformat(start_date) if start_date else None
            end = datetime.fromisoformat(end_date) + timedelta(days=1) if end_date else None
        except ValueError:
            raise HTTPException(422, "Use YYYY-MM-DD for custom date filters")

    join_conditions = [models.SaleTransaction.product_id == models.Product.id]
    if start:
        join_conditions.append(models.SaleTransaction.created_at >= start)
    if end:
        join_conditions.append(models.SaleTransaction.created_at < end)

    query = (
        db.query(
            models.Product.id.label("product_id"),
            models.Product.name.label("product_name"),
            models.Product.category,
            func.coalesce(func.sum(models.SaleTransaction.units_sold), 0).label("units_sold"),
            func.coalesce(func.sum(models.SaleTransaction.revenue), 0).label("revenue"),
            func.coalesce(func.sum(models.SaleTransaction.profit), 0).label("profit"),
        )
        .outerjoin(models.SaleTransaction, and_(*join_conditions))
        .filter(models.Product.shop_id == shop_id)
    )
    if search.strip():
        query = query.filter(func.lower(models.Product.name).contains(search.strip().casefold()))
    if category.strip():
        query = query.filter(models.Product.category == category.strip())

    rows = (
        query.group_by(models.Product.id)
        .having(func.sum(models.SaleTransaction.units_sold) > 0)
        .order_by(func.sum(models.SaleTransaction.revenue).desc())
        .all()
    )
    products = []
    for row in rows:
        revenue = round(float(row.revenue), 2)
        profit = round(float(row.profit), 2)
        products.append({
            "product_id": row.product_id,
            "product_name": row.product_name,
            "category": row.category,
            "units_sold": round(float(row.units_sold), 2),
            "revenue": revenue,
            "profit": profit,
            "margin_pct": round((profit / revenue * 100) if revenue else 0, 1),
        })
    return {
        "products": products,
        "categories": [category for (category,) in db.query(models.Product.category).filter(models.Product.shop_id == shop_id).distinct().all()],
        "totals": {
            "units_sold": round(sum(item["units_sold"] for item in products), 2),
            "revenue": round(sum(item["revenue"] for item in products), 2),
            "profit": round(sum(item["profit"] for item in products), 2),
        },
    }


# ---------- product deletion & price updates ----------

@app.delete("/api/products/{product_id}")
def delete_product(product_id: int, db: Session = Depends(get_db)):
    p = _get_product_or_404(db, product_id)
    name = p.name
    db.delete(p)
    db.commit()
    return {"status": "ok", "deleted_product_id": product_id, "name": name}


@app.post("/api/products/prices")
def update_product_prices(payload: schemas.PricesUpdateIn, db: Session = Depends(get_db)):
    p = _get_product_or_404(db, payload.product_id)
    if payload.selling_price is not None and payload.selling_price > 0:
        p.selling_price = float(payload.selling_price)
    if payload.cost_price is not None and payload.cost_price >= 0:
        p.cost_price = float(payload.cost_price)
    db.commit()
    db.refresh(p)
    return {
        "status": "ok", "product_id": p.id, "name": p.name,
        "selling_price": p.selling_price, "cost_price": p.cost_price
    }


# ---------- dashboard ----------

@app.get("/api/dashboard")
def dashboard(shop_id: int, timeframe: str = "total", db: Session = Depends(get_db)):
    products = db.query(models.Product).filter(models.Product.shop_id == shop_id).all()
    total_expected_demand = 0.0
    total_revenue = 0.0
    total_profit = 0.0
    stockout_risks = 0
    overstock_risks = 0
    to_reorder = 0
    alerts = []
    forecasts_by_product = []

    for p in products:
        result = _run_forecast(db, p, 7)
        analysis = inv.full_inventory_analysis(p, result)
        total_expected_demand += result["expected_demand"]
        
        # Calculate revenue & profit from sales history based on selected timeframe filter
        sales_records = db.query(models.SalesRecord).filter(models.SalesRecord.product_id == p.id).all()
        
        if timeframe == "1week":
            # Only latest week's sale
            latest = max(sales_records, key=lambda s: s.week_index, default=None)
            sales = [latest] if latest else []
            mult = 1.0
        elif timeframe == "1month":
            # Last 4 weeks recorded
            sales = sales_records
            mult = 1.0
        elif timeframe == "3months":
            sales = sales_records
            mult = 3.0
        elif timeframe == "1year":
            sales = sales_records
            mult = 13.0
        else:
            # "total" / All-time
            sales = sales_records
            mult = 1.0

        for s in sales:
            rev = s.units_sold * p.selling_price * mult
            prof = s.units_sold * (p.selling_price - p.cost_price) * mult
            total_revenue += rev
            total_profit += prof

        if analysis["stockout_risk"] in ("HIGH", "MEDIUM"):
            stockout_risks += 1
            alerts.append({"product": p.name, "type": "STOCKOUT", "level": analysis["stockout_risk"]})
        if analysis["overstock_risk"] in ("HIGH", "MEDIUM"):
            overstock_risks += 1
            alerts.append({"product": p.name, "type": "OVERSTOCK", "level": analysis["overstock_risk"]})
        if analysis["reorder"]["recommended_reorder_qty"] > 0:
            to_reorder += 1
        forecasts_by_product.append({
            "product_id": p.id, "product_name": p.name,
            "expected_demand_7d": result["expected_demand"],
            "stockout_risk": analysis["stockout_risk"],
            "overstock_risk": analysis["overstock_risk"],
        })

    return {
        "timeframe": timeframe,
        "kpis": {
            "products": len(products),
            "stockout_risks": stockout_risks,
            "overstock_risks": overstock_risks,
            "products_to_reorder": to_reorder,
            "expected_demand_7d": round(total_expected_demand, 1),
            "total_revenue": round(total_revenue, 2),
            "total_profit": round(total_profit, 2),
        },
        "alerts": alerts,
        "forecasts_by_product": forecasts_by_product,
    }


# ---------- inventory risks / recommendations ----------

@app.get("/api/inventory/risks")
def inventory_risks(shop_id: int, db: Session = Depends(get_db)):
    products = db.query(models.Product).filter(models.Product.shop_id == shop_id).all()
    out = []
    for p in products:
        result = _run_forecast(db, p, 7)
        analysis = inv.full_inventory_analysis(p, result)
        out.append({
            "product_id": p.id, "product_name": p.name, "category": p.category,
            "current_stock": p.current_stock, **analysis,
        })
    return out


@app.get("/api/recommendations")
def recommendations(shop_id: int, db: Session = Depends(get_db)):
    products = db.query(models.Product).filter(models.Product.shop_id == shop_id).all()
    out = []
    for p in products:
        result = _run_forecast(db, p, 14)
        analysis = inv.full_inventory_analysis(p, result)
        if analysis["reorder"]["recommended_reorder_qty"] > 0:
            out.append({
                "product_id": p.id, "product_name": p.name,
                "reorder_qty": analysis["reorder"]["recommended_reorder_qty"],
                "reason": analysis["reorder"]["reason"],
                "stockout_risk": analysis["stockout_risk"],
            })
    return out


# ---------- what-if simulation ----------

@app.post("/api/simulate")
def simulate(payload: schemas.SimulateRequest, db: Session = Depends(get_db)):
    product = _get_product_or_404(db, payload.product_id)

    baseline = _run_forecast(db, product, payload.horizon_days)
    baseline_analysis = inv.full_inventory_analysis(product, baseline)

    scenario_price = product.selling_price * (1 + payload.price_change_pct / 100)
    scenario = _run_forecast(
        db, product, payload.horizon_days,
        price_override=scenario_price,
        promo_override=payload.promotion_active,
        discount_override=payload.promotion_discount_pct,
        event_override=payload.event_active,
    )
    scenario_analysis = inv.full_inventory_analysis(product, scenario)

    pct_change = 0.0
    if baseline["expected_demand"] > 0:
        pct_change = round(
            (scenario["expected_demand"] - baseline["expected_demand"]) / baseline["expected_demand"] * 100, 1
        )

    return {
        "product": {"id": product.id, "name": product.name},
        "current_forecast": {
            "expected_demand": baseline["expected_demand"],
            "stockout_risk": baseline_analysis["stockout_risk"],
            "recommended_reorder_qty": baseline_analysis["reorder"]["recommended_reorder_qty"],
        },
        "scenario_forecast": {
            "expected_demand": scenario["expected_demand"],
            "percentage_change": pct_change,
            "stockout_risk": scenario_analysis["stockout_risk"],
            "recommended_reorder_qty": scenario_analysis["reorder"]["recommended_reorder_qty"],
        },
        "label": "Model-based scenario estimate — not a guaranteed outcome.",
    }


# ---------- AI assistant (RAG-lite) ----------

@app.post("/api/ai/chat")
def ai_chat(payload: schemas.ChatRequest, db: Session = Depends(get_db)):
    products = db.query(models.Product).filter(models.Product.shop_id == payload.shop_id).all()
    context_items = []
    for p in products:
        result = _run_forecast(db, p, 7)
        analysis = inv.full_inventory_analysis(p, result)
        promo = db.query(models.Promotion).filter(models.Promotion.product_id == p.id).first()
        event = db.query(models.EventInput).filter(models.EventInput.product_id == p.id).first()
        weekly = _weekly_sales_list(db, p.id)
        context_items.append(ai_service.build_product_context(p, result, analysis, promo, event, weekly))

    answer = ai_service.answer_question(payload.message, context_items)
    return {"answer": answer}


@app.get("/api/health")
def health():
    return {"status": "ok"}
