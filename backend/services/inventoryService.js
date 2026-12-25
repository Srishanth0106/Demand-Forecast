import { addDaysIso, diffDaysIso, todayIso } from "../utils/dateUtils.js";

/**
 * Deterministic inventory optimization engine (Node.js).
 * Computes available stock, lead-time demand, reorder point, MOQ-aligned
 * reorder quantity, expiry guardrails, and stockout/overstock risk levels.
 */
export function analyzeInventory(product, inventory, forecastResult) {
  const currentStock = Number(inventory?.current_stock ?? 0);
  const reservedStock = Number(inventory?.reserved_stock ?? 0);
  const incomingStockRaw = Number(inventory?.incoming_stock ?? 0);
  const leadTime = Math.max(0, Number(inventory?.supplier_lead_time ?? 3));
  const moq = Math.max(1, Number(inventory?.minimum_order_quantity ?? 1));
  const storedSafety = Math.max(0, Number(inventory?.safety_stock ?? 0));
  const expiryDate = inventory?.expiry_date || null;
  const incomingDeliveryDate = inventory?.incoming_delivery_date || null;

  const today = forecastResult?.start_date
    ? addDaysIso(forecastResult.start_date, -1)
    : todayIso();
  const requirementDate = addDaysIso(today, Math.max(1, leadTime));

  // Only include incoming stock expected on or before the lead-time requirement date
  const incomingArrivesInTime =
    incomingStockRaw > 0 &&
    (!incomingDeliveryDate || incomingDeliveryDate <= requirementDate);
  const effectiveIncoming = incomingArrivesInTime ? incomingStockRaw : 0;

  const availableStock = Math.max(0, currentStock - reservedStock + effectiveIncoming);

  const dailyForecast = forecastResult?.daily_forecast || [];
  const expectedHorizonDemand = Number(forecastResult?.expected_demand ?? 0);
  const avgDailyDemand = Number(forecastResult?.avg_daily_demand ?? 0);

  // Forecast demand during supplier lead time (never blindly use 30-day total for reorder)
  let leadTimeDemand = 0;
  if (leadTime === 0) {
    leadTimeDemand = avgDailyDemand;
  } else if (dailyForecast.length >= leadTime) {
    leadTimeDemand = dailyForecast
      .slice(0, leadTime)
      .reduce((sum, d) => sum + Number(d.predicted_demand ?? 0), 0);
  } else {
    const known = dailyForecast.reduce((sum, d) => sum + Number(d.predicted_demand ?? 0), 0);
    const remainingDays = Math.max(0, leadTime - dailyForecast.length);
    leadTimeDemand = known + remainingDays * avgDailyDemand;
  }
  leadTimeDemand = Math.round(leadTimeDemand * 10) / 10;

  const safetyStock = Math.max(storedSafety, Math.ceil(avgDailyDemand * 1.5));
  const reorderPoint = Math.round((leadTimeDemand + safetyStock) * 10) / 10;

  // Raw reorder from Section 9 formula:
  // reorder_quantity = max(0, forecasted_demand_during_lead_time + safety_stock - available_stock)
  let rawReorder = Math.max(0, leadTimeDemand + safetyStock - availableStock);
  let recommendedQty = rawReorder > 0 ? Math.ceil(rawReorder) : 0;

  const reasons = [];

  if (recommendedQty > 0 && recommendedQty < moq) {
    recommendedQty = moq;
    reasons.push(`Rounded up to minimum order quantity (${moq} units).`);
  }

  // Expiry guardrail to prevent waste
  let expiryWarning = null;
  if (expiryDate && recommendedQty > 0) {
    const daysToExpiry = diffDaysIso(today, expiryDate);
    if (daysToExpiry <= leadTime) {
      recommendedQty = 0;
      expiryWarning = `Existing batch expires in ${Math.max(0, daysToExpiry)} day(s) (before ${leadTime}d lead time); hold new orders until cleared.`;
    } else {
      const sellableBeforeExpiry = Math.max(0, Math.floor(avgDailyDemand * daysToExpiry));
      const maxAllowedOrder = Math.max(0, sellableBeforeExpiry - availableStock);
      if (recommendedQty > maxAllowedOrder) {
        recommendedQty = maxAllowedOrder;
        expiryWarning = `Capped reorder to ${recommendedQty} units to avoid waste before expiry (${expiryDate}).`;
      }
    }
  }

  if (expiryWarning) {
    reasons.push(expiryWarning);
  } else if (recommendedQty > 0) {
    reasons.unshift(
      `Lead-time demand (${leadTimeDemand.toFixed(1)} u over ${leadTime}d) plus safety stock (${safetyStock} u) exceeds available stock (${availableStock} u: ${currentStock} on-hand - ${reservedStock} reserved + ${effectiveIncoming} arriving in time).`
    );
  } else {
    reasons.unshift(
      `Available stock (${availableStock} u) covers ${leadTime}-day lead-time demand (${leadTimeDemand.toFixed(1)} u) plus safety stock (${safetyStock} u).`
    );
  }

  // Risk classifications over the active forecast horizon (matching UI badges)
  const stockoutRisk = classifyStockoutRisk(availableStock, expectedHorizonDemand, reorderPoint);
  const overstockRisk = classifyOverstockRisk(availableStock, expectedHorizonDemand);

  const sellingPrice = Number(product.price ?? 0);
  const costPrice = Number(product.cost_price ?? sellingPrice * 0.75);
  const unmet = Math.max(0, expectedHorizonDemand - availableStock);
  const excess = Math.max(0, availableStock - expectedHorizonDemand);

  return {
    current_stock: currentStock,
    reserved_stock: reservedStock,
    incoming_stock: incomingStockRaw,
    effective_incoming_stock: effectiveIncoming,
    available_stock: availableStock,
    safety_stock: safetyStock,
    supplier_lead_time: leadTime,
    minimum_order_quantity: moq,
    expiry_date: expiryDate,
    lead_time_demand: leadTimeDemand,
    reorder_point: reorderPoint,
    expected_demand: expectedHorizonDemand,
    avg_daily_demand: avgDailyDemand,
    days_of_cover: avgDailyDemand > 0 ? Math.floor(availableStock / avgDailyDemand) : null,
    stockout_risk: stockoutRisk,
    overstock_risk: overstockRisk,
    lost_sales: {
      potential_unmet_demand: Math.round(unmet * 10) / 10,
      potential_lost_revenue: Math.round(unmet * sellingPrice * 100) / 100,
    },
    excess_cost: {
      potential_excess_units: Math.round(excess * 10) / 10,
      potential_excess_cost: Math.round(excess * costPrice * 100) / 100,
    },
    reorder: {
      recommended_reorder_qty: recommendedQty,
      safety_stock: safetyStock,
      reorder_point: reorderPoint,
      reason: reasons.join(" "),
    },
  };
}

function classifyStockoutRisk(availableStock, expectedDemand, reorderPoint) {
  if (expectedDemand <= 0 && reorderPoint <= 0) return "LOW";
  if (availableStock <= reorderPoint * 0.5 || (expectedDemand > 0 && availableStock / expectedDemand < 0.5)) {
    return "HIGH";
  }
  if (availableStock <= reorderPoint || (expectedDemand > 0 && availableStock / expectedDemand < 1.0)) {
    return "MEDIUM";
  }
  return "LOW";
}

function classifyOverstockRisk(availableStock, expectedDemand) {
  if (expectedDemand <= 0) return availableStock > 0 ? "HIGH" : "LOW";
  const ratio = availableStock / expectedDemand;
  if (ratio > 3.0) return "HIGH";
  if (ratio > 1.8) return "MEDIUM";
  return "LOW";
}
