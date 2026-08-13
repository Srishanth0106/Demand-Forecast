"""
Deterministic inventory analysis. No LLM involvement — the AI layer only
*explains* these numbers, never invents or overrides them.
"""
from math import ceil


def classify_stockout_risk(current_stock: float, expected_demand: float) -> str:
    if expected_demand <= 0:
        return "LOW"
    ratio = current_stock / expected_demand
    if ratio < 0.5:
        return "HIGH"
    if ratio < 1.0:
        return "MEDIUM"
    return "LOW"


def classify_overstock_risk(current_stock: float, expected_demand: float) -> str:
    if expected_demand <= 0:
        return "HIGH" if current_stock > 0 else "LOW"
    ratio = current_stock / expected_demand
    if ratio > 3.0:
        return "HIGH"
    if ratio > 1.8:
        return "MEDIUM"
    return "LOW"


def potential_lost_sales(current_stock: float, expected_demand: float, selling_price: float) -> dict:
    unmet = max(0.0, expected_demand - current_stock)
    return {
        "potential_unmet_demand": round(unmet, 1),
        "potential_lost_revenue": round(unmet * selling_price, 2),
    }


def excess_inventory_cost(current_stock: float, expected_demand: float, cost_price: float) -> dict:
    excess = max(0.0, current_stock - expected_demand)
    return {
        "potential_excess_units": round(excess, 1),
        "potential_excess_cost": round(excess * cost_price, 2),
    }


def recommend_reorder(current_stock: float, expected_demand: float, minimum_stock: float,
                       supplier_lead_time_days: int, avg_daily_demand: float) -> dict:
    # Safety stock covers demand during supplier lead time, plus a small buffer.
    safety_stock = max(minimum_stock, avg_daily_demand * supplier_lead_time_days * 1.2)
    raw_reorder = expected_demand + safety_stock - current_stock
    reorder_qty = max(0, ceil(raw_reorder))

    if reorder_qty <= 0:
        reason = "Current stock and safety buffer already cover expected demand for this horizon."
    else:
        reason = (
            f"Expected demand ({expected_demand:.0f} units) plus a safety buffer for the "
            f"{supplier_lead_time_days}-day supplier lead time exceeds current inventory "
            f"({current_stock:.0f} units)."
        )
    return {
        "recommended_reorder_qty": reorder_qty,
        "safety_stock": round(safety_stock, 1),
        "reason": reason,
    }


def full_inventory_analysis(product, forecast_result: dict) -> dict:
    expected_demand = forecast_result["expected_demand"]
    avg_daily = forecast_result["avg_daily_demand"]
    stock = product.current_stock

    stockout_risk = classify_stockout_risk(stock, expected_demand)
    overstock_risk = classify_overstock_risk(stock, expected_demand)
    lost_sales = potential_lost_sales(stock, expected_demand, product.selling_price)
    excess_cost = excess_inventory_cost(stock, expected_demand, product.cost_price)
    reorder = recommend_reorder(
        stock, expected_demand, product.minimum_stock,
        product.supplier_lead_time_days, avg_daily
    )

    return {
        "current_stock": stock,
        "expected_demand": expected_demand,
        "stockout_risk": stockout_risk,
        "overstock_risk": overstock_risk,
        "lost_sales": lost_sales,
        "excess_cost": excess_cost,
        "reorder": reorder,
    }
