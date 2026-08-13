"""
Seeds the built-in Demo Store ("Sri Lakshmi Kirana") so judges can explore
ForecastIQ without entering any data manually.

Run with: python -m app.seed_demo   (from the backend/ directory)
"""
from .database import SessionLocal, engine, Base
from . import models

Base.metadata.create_all(bind=engine)

# (name, category, selling_price, cost_price, current_stock, minimum_stock,
#  lead_time_days, reference_name, weekly_sales[4], promo(active,pct), event(name,impact,active))
DEMO_PRODUCTS = [
    # HIGH stockout risk: low stock vs strong rising demand
    ("Milk 1L", "Dairy", 60, 45, 40, 20, 2, "Milk 1L",
     [280, 295, 310, 325], (True, 10), ("Diwali", "High", True)),
    # Healthy / balanced
    ("Bread", "Bakery", 35, 25, 150, 60, 1, "Bread",
     [180, 175, 190, 205], (False, 0), ("", "Low", False)),
    # HIGH demand / seasonal spike item
    ("Coke 750ml", "Beverages", 45, 32, 90, 40, 3, "Coke 750ml",
     [120, 145, 160, 175], (True, 15), ("Diwali", "High", True)),
    # Overstock risk: too much stock vs modest demand
    ("Biscuits", "Snacks", 20, 14, 500, 60, 2, "Biscuits",
     [150, 140, 145, 135], (False, 0), ("", "Low", False)),
    # Staple, steady, low risk
    ("Rice 5kg", "Staples", 260, 210, 120, 30, 4, "Rice 5kg",
     [65, 70, 68, 72], (False, 0), ("", "Low", False)),
    # Cooking Oil - mild overstock
    ("Cooking Oil 1L", "Staples", 150, 120, 220, 25, 5, "Cooking Oil 1L",
     [50, 48, 55, 52], (False, 0), ("", "Low", False)),
    # Chocolate - seasonal / event-driven, moderate stock
    ("Chocolate", "Snacks", 40, 28, 100, 30, 2, "Chocolate",
     [95, 110, 130, 150], (True, 10), ("Diwali", "Medium", True)),
]


def seed():
    db = SessionLocal()
    try:
        existing = db.query(models.Shop).filter(models.Shop.name == "Sri Lakshmi Kirana").first()
        if existing:
            print(f"Demo shop already exists (id={existing.id}), skipping seed.")
            return existing.id

        shop = models.Shop(name="Sri Lakshmi Kirana", shop_type="Kirana", location="Bengaluru, Karnataka")
        db.add(shop); db.commit(); db.refresh(shop)

        for (name, cat, sp, cp, stock, minstock, lead, ref, weekly, promo, event) in DEMO_PRODUCTS:
            product = models.Product(
                shop_id=shop.id, name=name, category=cat,
                selling_price=sp, cost_price=cp, current_stock=stock,
                minimum_stock=minstock, supplier_lead_time_days=lead,
                reference_name=ref,
            )
            db.add(product); db.commit(); db.refresh(product)

            for i, units in enumerate(weekly, start=1):
                db.add(models.SalesRecord(
                    product_id=product.id, week_index=i,
                    week_label=f"Week {i}", units_sold=units
                ))

            db.add(models.Promotion(product_id=product.id, is_active=promo[0], discount_pct=promo[1]))
            db.add(models.EventInput(product_id=product.id, event_name=event[0],
                                      impact=event[1], is_active=event[2]))
            db.commit()

        print(f"Seeded demo shop 'Sri Lakshmi Kirana' with id={shop.id} and {len(DEMO_PRODUCTS)} products.")
        return shop.id
    finally:
        db.close()


if __name__ == "__main__":
    seed()
