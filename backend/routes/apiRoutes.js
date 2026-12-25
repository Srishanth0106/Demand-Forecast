import { Router } from "express";
import {
  registerUser,
  loginUser,
  listShops,
  getShop,
  createShop,
  updateShop,
} from "../controllers/authController.js";
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  sellProduct,
  addStock,
  updatePrices,
  updateLeadTime,
} from "../controllers/productController.js";
import {
  listSales,
  getProductSales,
  createSale,
  updateSale,
  importSalesCsv,
  getSalesStatus,
  setDayStatus,
  confirmZeroSales,
  getSalesReport,
} from "../controllers/salesController.js";
import {
  listInventory,
  getInventoryByProduct,
  updateInventoryByProduct,
  getInventoryRisks,
  getInventoryRecommendations,
  createPurchaseOrder,
  listPurchaseOrders,
  receivePurchaseOrder,
} from "../controllers/inventoryController.js";
import {
  generateForecast,
  getForecastFreshness,
  regenerateForecasts,
  listForecasts,
  getProductForecast,
  getProductDailyForecast,
  simulateScenario,
} from "../controllers/forecastController.js";
import { getDashboardSummary } from "../controllers/dashboardController.js";
import {
  chatWithAgent,
  getChatHistory,
  clearChatHistory,
} from "../ai-service/chatController.js";
import { checkMlHealth } from "../services/mlClient.js";

const router = Router();

// Health
router.get("/health", async (_req, res) => {
  let ml = { status: "unknown" };
  try {
    ml = await checkMlHealth();
  } catch {
    ml = { status: "unreachable" };
  }
  res.json({ status: "ok", ml_service: ml });
});

// Auth & Shops
router.post("/auth/register", registerUser);
router.post("/auth/login", loginUser);
router.get("/shops", listShops);
router.get("/shop/:shop_id", getShop);
router.put("/shop/:shop_id", updateShop);
router.post("/shop", createShop);

// Products
router.get("/products", listProducts);
router.post("/products/sell", sellProduct);
router.post("/products/stock", addStock);
router.post("/products/prices", updatePrices);
router.post("/products/lead-time", updateLeadTime);
router.get("/products/:id", getProduct);
router.post("/products", createProduct);
router.put("/products/:id", updateProduct);
router.delete("/products/:id", deleteProduct);

// Sales (specific paths before :productId / :id)
router.get("/sales/status", getSalesStatus);
router.post("/sales/import", importSalesCsv);
router.post("/sales/day-status", setDayStatus);
router.post("/sales/confirm-zero", confirmZeroSales);
router.get("/sales", listSales);
router.post("/sales", createSale);
router.put("/sales/:id", updateSale);
router.get("/sales/:productId", getProductSales);
router.get("/sales-report", getSalesReport);

// Inventory & Purchase Orders
router.get("/inventory/recommendations", getInventoryRecommendations);
router.get("/inventory/risks", getInventoryRisks);
router.get("/inventory", listInventory);
router.get("/inventory/:productId", getInventoryByProduct);
router.put("/inventory/:productId", updateInventoryByProduct);
router.get("/purchase-orders", listPurchaseOrders);
router.post("/purchase-orders", createPurchaseOrder);
router.post("/purchase-orders/:id/receive", receivePurchaseOrder);

// Forecasting & What-if Simulation (specific paths before :productId)
router.get("/forecast/status", getForecastFreshness);
router.post("/forecast/regenerate", regenerateForecasts);
router.post("/forecast/generate", generateForecast);
router.post("/forecast", generateForecast);
router.get("/forecast", listForecasts);
router.get("/forecast/:productId/daily", getProductDailyForecast);
router.get("/forecast/:productId", getProductForecast);
router.post("/simulate", simulateScenario);

// Dashboard
router.get("/dashboard/summary", getDashboardSummary);
router.get("/dashboard", getDashboardSummary);

// GenAI Assistant (LangChain.js agent in backend/ai-service)
router.post("/ai/chat", chatWithAgent);
router.get("/ai/history", getChatHistory);
router.delete("/ai/history", clearChatHistory);

export default router;
