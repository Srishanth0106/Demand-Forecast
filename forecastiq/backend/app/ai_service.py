"""
Modular AI explanation layer.

- The backend NEVER lets the LLM invent numbers: all statistics are
  computed by ml_engine / inventory_engine and passed IN as context.
- Provider is swappable via AI_PROVIDER env var: "gemini" | "groq" | "none".
  If no API key is configured (as in this sandbox), falls back to a
  template-based explanation so the demo still works end-to-end offline.
- This also implements the lightweight "RAG": `build_context()` retrieves
  the relevant structured facts about a shop/product (inventory, sales
  trend, promo, event, forecast, recommendation) and that context is what
  gets fed to the LLM prompt — no vector DB needed for this MVP.
"""
import os
import json
import urllib.request

AI_PROVIDER = os.environ.get("AI_PROVIDER", "none")  # "gemini" | "groq" | "none"
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "")


def _call_gemini(prompt: str) -> str | None:
    if not GEMINI_API_KEY:
        return None
    try:
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"gemini-1.5-flash:generateContent?key={GEMINI_API_KEY}"
        )
        payload = json.dumps({"contents": [{"parts": [{"text": prompt}]}]}).encode()
        req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read())
        return data["candidates"][0]["content"]["parts"][0]["text"]
    except Exception:
        return None


def _call_groq(prompt: str) -> str | None:
    if not GROQ_API_KEY:
        return None
    try:
        url = "https://api.groq.com/openai/v1/chat/completions"
        payload = json.dumps({
            "model": "llama-3.1-8b-instant",
            "messages": [{"role": "user", "content": prompt}],
        }).encode()
        req = urllib.request.Request(url, data=payload, headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {GROQ_API_KEY}",
        })
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read())
        return data["choices"][0]["message"]["content"]
    except Exception:
        return None


def _call_llm(prompt: str) -> str | None:
    if AI_PROVIDER == "gemini":
        return _call_gemini(prompt)
    if AI_PROVIDER == "groq":
        return _call_groq(prompt)
    return None


def build_product_context(product, forecast_result: dict, analysis: dict,
                           promotion=None, event=None, weekly_sales=None) -> dict:
    """RAG-lite: assemble the exact structured facts relevant to this product."""
    trend = "insufficient data"
    if weekly_sales and len(weekly_sales) >= 2:
        trend = "increasing" if weekly_sales[-1] > weekly_sales[0] else \
                "decreasing" if weekly_sales[-1] < weekly_sales[0] else "flat"
    return {
        "product_name": product.name,
        "category": product.category,
        "current_stock": product.current_stock,
        "selling_price": product.selling_price,
        "cost_price": product.cost_price,
        "supplier_lead_time_days": product.supplier_lead_time_days,
        "recent_sales_trend": trend,
        "forecast_horizon_days": forecast_result["horizon_days"],
        "expected_demand": forecast_result["expected_demand"],
        "avg_daily_demand": forecast_result["avg_daily_demand"],
        "peak_daily_demand": forecast_result["peak_daily_demand"],
        "stockout_risk": analysis["stockout_risk"],
        "overstock_risk": analysis["overstock_risk"],
        "potential_lost_revenue": analysis["lost_sales"]["potential_lost_revenue"],
        "potential_excess_cost": analysis["excess_cost"]["potential_excess_cost"],
        "recommended_reorder_qty": analysis["reorder"]["recommended_reorder_qty"],
        "promotion_active": bool(promotion and promotion.is_active),
        "promotion_discount_pct": promotion.discount_pct if promotion else 0,
        "event_active": bool(event and event.is_active),
        "event_name": event.event_name if event else "",
        "event_impact": event.impact if event else "Low",
    }


def _template_fallback(context: dict, question: str | None = None) -> str:
    """Offline, deterministic explanation used when no LLM provider/key is
    configured — keeps the demo fully functional without network access."""
    c = context
    lines = []
    lines.append(
        f"{c['product_name']}: demand is {c['recent_sales_trend']} over the recent period, "
        f"with expected demand of {c['expected_demand']:.0f} units over the next "
        f"{c['forecast_horizon_days']} days (avg {c['avg_daily_demand']:.0f}/day, "
        f"peak {c['peak_daily_demand']:.0f}/day)."
    )
    lines.append(
        f"Current stock is {c['current_stock']:.0f} units, giving a {c['stockout_risk']} "
        f"stockout risk and {c['overstock_risk']} overstock risk."
    )
    if c["stockout_risk"] in ("HIGH", "MEDIUM"):
        lines.append(
            f"If stock isn't replenished, potential lost revenue is estimated at "
            f"₹{c['potential_lost_revenue']:.0f}."
        )
    if c["overstock_risk"] in ("HIGH", "MEDIUM"):
        lines.append(
            f"Excess inventory could tie up roughly ₹{c['potential_excess_cost']:.0f} in capital."
        )
    if c["recommended_reorder_qty"] > 0:
        lines.append(
            f"Recommended action: reorder {c['recommended_reorder_qty']:.0f} units, "
            f"accounting for the {c['supplier_lead_time_days']}-day supplier lead time."
        )
    else:
        lines.append("No reorder is currently needed — stock covers the forecasted demand.")
    if c["promotion_active"]:
        lines.append(f"An active {c['promotion_discount_pct']:.0f}% promotion is factored into this forecast.")
    if c["event_active"]:
        lines.append(f"The upcoming '{c['event_name']}' event ({c['event_impact']} impact) is also factored in.")
    return " ".join(lines)


def explain_chart(context: dict) -> str:
    prompt = (
        "You are a retail forecasting assistant for a small shop owner. "
        "Using ONLY the numbers below (do not invent any numbers), write a "
        "2-3 sentence plain-language explanation of what this chart/data means "
        "for their business.\n\nData:\n" + json.dumps(context, indent=2)
    )
    result = _call_llm(prompt)
    return result.strip() if result else _template_fallback(context)


def answer_question(question: str, context_items: list[dict]) -> str:
    prompt = (
        "You are ForecastIQ, an AI assistant for a small kirana/grocery shop owner. "
        "Answer the owner's question using ONLY the structured data provided below — "
        "never invent numbers. Be concise and practical.\n\n"
        f"Shop data:\n{json.dumps(context_items, indent=2)}\n\n"
        f"Owner's question: {question}"
    )
    result = _call_llm(prompt)
    if result:
        return result.strip()

    # Offline fallback: simple rule-based routing over the retrieved context.
    if not context_items:
        return "I don't have enough product data yet to answer that — add some products and sales history first."

    q = question.lower()
    # If the question names a specific product, answer about that product directly
    # (e.g. "Why should I reorder Milk?") before falling back to generic routing.
    named = [c for c in context_items if c["product_name"].lower().split()[0] in q]
    if named and ("why" in q or "explain" in q):
        return _template_fallback(named[0], question)
    if "reorder" in q or "order" in q:
        need = [c for c in context_items if c["recommended_reorder_qty"] > 0]
        if not need:
            return "No products currently need reordering — stock levels cover forecasted demand."
        parts = [f"{c['product_name']} ({c['recommended_reorder_qty']:.0f} units — {c['stockout_risk']} stockout risk)" for c in need]
        return "Based on current forecasts, you should reorder: " + "; ".join(parts) + "."
    if "stockout" in q or "shortage" in q or "run out" in q:
        risky = [c for c in context_items if c["stockout_risk"] in ("HIGH", "MEDIUM")]
        if not risky:
            return "No products are currently at meaningful stockout risk."
        return "Products at stockout risk: " + ", ".join(f"{c['product_name']} ({c['stockout_risk']})" for c in risky) + "."
    if "overstock" in q or "excess" in q:
        risky = [c for c in context_items if c["overstock_risk"] in ("HIGH", "MEDIUM")]
        if not risky:
            return "No products are currently overstocked."
        return "Overstocked products: " + ", ".join(f"{c['product_name']} ({c['overstock_risk']})" for c in risky) + "."
    if "sell the most" in q or "highest demand" in q or "top" in q:
        top = max(context_items, key=lambda c: c["expected_demand"])
        return f"{top['product_name']} is expected to have the highest demand: {top['expected_demand']:.0f} units over the forecast horizon."
    # Default: return the first matching product's explanation
    for c in context_items:
        if c["product_name"].lower() in q:
            return _template_fallback(c, question)
    return _template_fallback(context_items[0], question)
