import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  LineChart, Line, BarChart, Bar, Area, ComposedChart, ReferenceLine, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer
} from 'recharts';
import {
  LayoutDashboard,
  Package,
  TrendingUp,
  ShieldAlert,
  Zap,
  BotMessageSquare,
  RefreshCw,
  PlusCircle,
  History,
  Store,
  ShoppingCart,
  LogOut,
  UserCheck,
  Clock,
  ZapIcon,
  X,
  Trash2,
  Tag,
  DollarSign,
  TrendingDown
} from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";
const api = axios.create({ baseURL: API_BASE });

const RISK_COLOR = { LOW: "stamp-low", MEDIUM: "stamp-medium", HIGH: "stamp-high" };

const CATEGORIES = [
  "Dairy",
  "Bakery",
  "Beverages",
  "Staples",
  "Grocery",
  "Personal Care",
  "Snacks & Confectionery",
  "General"
];

function RiskStamp({ level }) {
  return <span className={`stamp ${RISK_COLOR[level] || "stamp-low"}`}>{level || "LOW"}</span>;
}

function KpiCard({ label, value, accent, onClick }) {
  return (
    <button
      type="button"
      className={`ledger-card tag-corner p-5 text-left w-full ${onClick ? "cursor-pointer hover:-translate-y-0.5 hover:shadow-md transition-all" : ""}`}
      onClick={onClick}
      disabled={!onClick}
    >
      <div className="text-xs font-mono uppercase tracking-wide text-[var(--ink-soft)] mb-2">{label}</div>
      <div className="font-display text-3xl font-800" style={{ color: accent || "var(--ink)" }}>{value}</div>
    </button>
  );
}

// ---------------- QUICK ACTION MODAL ----------------
function QuickActionModal({ product, onClose, onSuccess, onDelete }) {
  const [activeTab, setActiveTab] = useState("sale"); // "sale" | "stock" | "prices" | "lead"
  const [unitsSold, setUnitsSold] = useState("");
  const [addStockUnits, setAddStockUnits] = useState("");
  const [sellingPrice, setSellingPrice] = useState(product.selling_price || "");
  const [costPrice, setCostPrice] = useState(product.cost_price || "");
  const [leadTimeDays, setLeadTimeDays] = useState(product.supplier_lead_time_days || 3);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  if (!product) return null;

  const handleSale = async (e) => {
    e.preventDefault();
    if (!unitsSold || parseFloat(unitsSold) <= 0) return;
    setLoading(true); setError(null);
    try {
      const res = await api.post(`/api/products/sell`, {
        product_id: product.id,
        units_sold: parseFloat(unitsSold)
      });
      onSuccess(`Sold ${res.data.units_sold} units of ${product.name}! Earned ₹${res.data.revenue_earned}. Stock is now ${res.data.current_stock} units.`);
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to record sale.");
    } finally { setLoading(false); }
  };

  const handleAddStock = async (e) => {
    e.preventDefault();
    if (!addStockUnits || parseFloat(addStockUnits) <= 0) return;
    setLoading(true); setError(null);
    try {
      const res = await api.post(`/api/products/stock`, {
        product_id: product.id,
        add_stock: parseFloat(addStockUnits)
      });
      onSuccess(`Added +${addStockUnits} stock to ${product.name}. Updated stock is now ${res.data.current_stock} units.`);
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to update stock.");
    } finally { setLoading(false); }
  };

  const handleUpdatePrices = async (e) => {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const res = await api.post(`/api/products/prices`, {
        product_id: product.id,
        selling_price: parseFloat(sellingPrice),
        cost_price: parseFloat(costPrice)
      });
      onSuccess(`Updated prices for ${product.name}: Selling Price ₹${res.data.selling_price}, Cost Price ₹${res.data.cost_price}.`);
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to update prices.");
    } finally { setLoading(false); }
  };

  const handleLeadTime = async (e) => {
    e.preventDefault();
    if (!leadTimeDays || parseInt(leadTimeDays) <= 0) return;
    setLoading(true); setError(null);
    try {
      const res = await api.post(`/api/products/lead-time`, {
        product_id: product.id,
        lead_time_days: parseInt(leadTimeDays)
      });
      onSuccess(`Updated lead time for ${product.name} to ${res.data.supplier_lead_time_days} days.`);
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to update lead time.");
    } finally { setLoading(false); }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Are you sure you want to delete ${product.name}?`)) return;
    setLoading(true);
    try {
      await api.delete(`/api/products/${product.id}`);
      onSuccess(`Deleted product ${product.name}.`);
      if (onDelete) onDelete(product.id);
      onClose();
    } catch (err) {
      setError("Failed to delete product.");
    } finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 fade-in">
      <div className="ledger-card p-6 max-w-md w-full border-2 border-[var(--bazaar-green)] shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1 rounded hover:bg-[#F0EBDA] text-[var(--ink-soft)] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 mb-2">
          <ZapIcon className="w-5 h-5 text-[var(--turmeric)]" />
          <h2 className="font-display font-800 text-lg">Quick Action: {product.name}</h2>
        </div>
        <p className="text-xs text-[var(--ink-soft)] mb-4 font-mono">
          Stock: <span className="font-bold text-[var(--ink)]">{product.current_stock}</span> | Sell Price: <span className="font-bold text-[var(--ink)]">₹{product.selling_price}</span> | Cost: <span className="font-bold text-[var(--ink)]">₹{product.cost_price}</span>
        </p>

        {error && (
          <div className="mb-3 p-3 rounded bg-rose-50 text-rose-900 border border-rose-200 text-xs font-semibold">
            {error}
          </div>
        )}

        {/* Modal Tabs */}
        <div className="flex border-b border-[var(--line)] mb-4 gap-1 overflow-x-auto">
          <button
            className={`pb-2 px-2.5 text-xs font-semibold border-b-2 cursor-pointer transition-colors shrink-0 ${
              activeTab === "sale" ? "border-[var(--bazaar-green)] text-[var(--bazaar-green)] font-bold" : "border-transparent text-[var(--ink-soft)]"
            }`}
            onClick={() => setActiveTab("sale")}
          >
            🛒 Record Sale
          </button>
          <button
            className={`pb-2 px-2.5 text-xs font-semibold border-b-2 cursor-pointer transition-colors shrink-0 ${
              activeTab === "stock" ? "border-[var(--turmeric)] text-[var(--turmeric)] font-bold" : "border-transparent text-[var(--ink-soft)]"
            }`}
            onClick={() => setActiveTab("stock")}
          >
            📦 Add Stock
          </button>
          <button
            className={`pb-2 px-2.5 text-xs font-semibold border-b-2 cursor-pointer transition-colors shrink-0 ${
              activeTab === "prices" ? "border-emerald-600 text-emerald-700 font-bold" : "border-transparent text-[var(--ink-soft)]"
            }`}
            onClick={() => setActiveTab("prices")}
          >
            🏷️ Edit Prices
          </button>
          <button
            className={`pb-2 px-2.5 text-xs font-semibold border-b-2 cursor-pointer transition-colors shrink-0 ${
              activeTab === "lead" ? "border-indigo-600 text-indigo-700 font-bold" : "border-transparent text-[var(--ink-soft)]"
            }`}
            onClick={() => setActiveTab("lead")}
          >
            🕒 Lead Time
          </button>
        </div>

        {/* Tab 1: Record Sale */}
        {activeTab === "sale" && (
          <form onSubmit={handleSale} className="space-y-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Quantity Sold (Units)</label>
              <input
                required
                type="number"
                step="1"
                value={unitsSold}
                onChange={e => setUnitsSold(e.target.value)}
                placeholder="e.g. 5"
              />
            </div>
            {unitsSold > 0 && (
              <div className="text-xs font-mono text-emerald-800 bg-emerald-50 p-2.5 rounded border border-emerald-200">
                Revenue: <span className="font-bold">₹{(parseFloat(unitsSold) * product.selling_price).toFixed(2)}</span> | Profit: <span className="font-bold">₹{(parseFloat(unitsSold) * (product.selling_price - product.cost_price)).toFixed(2)}</span>
              </div>
            )}
            <button className="btn-primary w-full" disabled={loading}>
              {loading ? "Recording..." : "Record Sale & Update Revenue"}
            </button>
          </form>
        )}

        {/* Tab 2: Add Stock */}
        {activeTab === "stock" && (
          <form onSubmit={handleAddStock} className="space-y-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Units to Add (+)</label>
              <input
                required
                type="number"
                step="1"
                value={addStockUnits}
                onChange={e => setAddStockUnits(e.target.value)}
                placeholder="e.g. 50"
              />
            </div>
            {addStockUnits > 0 && (
              <div className="text-xs font-mono text-amber-900 bg-amber-50 p-2.5 rounded border border-amber-200">
                Updated Total Stock: <span className="font-bold">{product.current_stock + parseFloat(addStockUnits)} units</span>
              </div>
            )}
            <button className="btn-secondary w-full border-[var(--turmeric)] hover:border-amber-600" disabled={loading}>
              {loading ? "Updating..." : "Add & Replenish Stock"}
            </button>
          </form>
        )}

        {/* Tab 3: Edit Prices */}
        {activeTab === "prices" && (
          <form onSubmit={handleUpdatePrices} className="space-y-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Selling Price (₹)</label>
              <input
                required
                type="number"
                step="0.01"
                value={sellingPrice}
                onChange={e => setSellingPrice(e.target.value)}
              />
            </div>
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Cost Price (₹)</label>
              <input
                required
                type="number"
                step="0.01"
                value={costPrice}
                onChange={e => setCostPrice(e.target.value)}
              />
            </div>
            {sellingPrice > 0 && costPrice > 0 && (
              <div className="text-xs font-mono text-emerald-800 bg-emerald-50 p-2.5 rounded border border-emerald-200">
                Profit Margin per unit: <span className="font-bold">₹{(parseFloat(sellingPrice) - parseFloat(costPrice)).toFixed(2)}</span>
              </div>
            )}
            <button className="btn-primary w-full bg-emerald-700 hover:bg-emerald-800" disabled={loading}>
              {loading ? "Updating Prices..." : "Update Product Prices"}
            </button>
          </form>
        )}

        {/* Tab 4: Update Lead Time */}
        {activeTab === "lead" && (
          <form onSubmit={handleLeadTime} className="space-y-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Supplier Lead Time (Days)</label>
              <input
                required
                type="number"
                step="1"
                value={leadTimeDays}
                onChange={e => setLeadTimeDays(e.target.value)}
                placeholder="e.g. 3"
              />
            </div>
            <div className="text-xs text-indigo-900 bg-indigo-50 p-2.5 rounded border border-indigo-200 font-mono">
              Note: Lead time days countdown automatically day-by-day towards arrival.
            </div>
            <button className="btn-secondary w-full border-indigo-300 hover:border-indigo-600 text-indigo-950" disabled={loading}>
              {loading ? "Saving..." : "Set Lead Time Days"}
            </button>
          </form>
        )}

        <div className="mt-5 pt-3 border-t border-[var(--line)] flex justify-between items-center">
          <button
            type="button"
            className="text-xs text-rose-700 hover:text-rose-900 font-semibold flex items-center gap-1 cursor-pointer"
            onClick={handleDelete}
            disabled={loading}
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Product
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- AUTHENTICATION SCREEN ----------------
function AuthScreen({ onLoginSuccess }) {
  const [isRegister, setIsRegister] = useState(false);
  const [form, setForm] = useState({
    username: "",
    email: "",
    password: "",
    shop_name: "",
    shop_type: "Kirana",
    location: ""
  });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (isRegister) {
        const res = await api.post(`/api/auth/register`, {
          username: form.username,
          email: form.email,
          password: form.password,
          shop_name: form.shop_name || `${form.username}'s Store`,
          shop_type: form.shop_type || "Kirana",
          location: form.location || "Local Market"
        });
        onLoginSuccess(res.data);
      } else {
        const res = await api.post(`/api/auth/login`, {
          username: form.username,
          password: form.password
        });
        onLoginSuccess(res.data);
      }
    } catch (err) {
      setError(err.response?.data?.detail || "Authentication failed. Please check credentials.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/api/shops`);
      if (res.data && res.data.length > 0) {
        onLoginSuccess({
          id: 0,
          username: "demo_owner",
          email: "demo@forecastiq.internal",
          shop_id: res.data[0].id,
          shop_name: res.data[0].name
        });
      }
    } catch {
      setError("Could not reach demo shop.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] p-4">
      <div className="ledger-card p-8 max-w-md w-full border-2 border-[var(--bazaar-green)] shadow-xl fade-in">
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-[var(--bazaar-green)] mx-auto flex items-center justify-center text-white font-display font-800 text-2xl mb-3 shadow-md">
            F
          </div>
          <h1 className="font-display text-2xl font-800 text-[var(--ink)]">ForecastIQ Portal</h1>
          <p className="text-xs text-[var(--ink-soft)] mt-1 font-mono">
            {isRegister ? "Create shop owner account" : "Sign in to manage inventory & forecasts"}
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 text-rose-900 border border-rose-200 text-xs font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Username</label>
            <input
              required
              type="text"
              value={form.username}
              onChange={e => setForm({ ...form, username: e.target.value })}
              placeholder="e.g. store_owner"
            />
          </div>

          {isRegister && (
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Email Address</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })}
                placeholder="owner@kirana.com"
              />
            </div>
          )}

          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Password</label>
            <input
              required
              type="password"
              value={form.password}
              onChange={e => setForm({ ...form, password: e.target.value })}
              placeholder="••••••••"
            />
          </div>

          {isRegister && (
            <>
              <div>
                <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Shop Name</label>
                <input
                  value={form.shop_name}
                  onChange={e => setForm({ ...form, shop_name: e.target.value })}
                  placeholder="e.g. Sri Lakshmi Kirana"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Shop Type</label>
                  <select
                    value={form.shop_type}
                    onChange={e => setForm({ ...form, shop_type: e.target.value })}
                  >
                    <option value="Kirana">Kirana</option>
                    <option value="Grocery">Grocery</option>
                    <option value="General Store">General Store</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Location</label>
                  <input
                    value={form.location}
                    onChange={e => setForm({ ...form, location: e.target.value })}
                    placeholder="Bengaluru"
                  />
                </div>
              </div>
            </>
          )}

          <button className="btn-primary w-full mt-2" disabled={loading}>
            {loading ? "Processing…" : isRegister ? "Create Account & Shop" : "Sign In"}
          </button>
        </form>

        <div className="mt-4 pt-4 border-t border-[var(--line)] flex justify-between items-center text-xs">
          <button
            type="button"
            className="text-[var(--bazaar-green)] font-semibold hover:underline cursor-pointer"
            onClick={() => { setIsRegister(!isRegister); setError(null); }}
          >
            {isRegister ? "Already registered? Sign in" : "New store owner? Register here"}
          </button>
        </div>

        <div className="mt-4 text-center">
          <button
            type="button"
            className="text-xs text-[var(--ink-soft)] hover:text-[var(--ink)] font-mono underline cursor-pointer"
            onClick={handleDemoLogin}
          >
            Or login directly as Demo Store Owner
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- SIDEBAR COMPONENT ----------------
function Sidebar({ page, setPage, shop, user, onLogout }) {
  const items = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "products", label: "Products & Stock", icon: Package },
    { id: "sales", label: "Sales History", icon: History },
    { id: "forecast", label: "Forecast", icon: TrendingUp },
    { id: "inventory", label: "Inventory Advisor", icon: ShieldAlert },
    { id: "whatif", label: "What-if Simulator", icon: Zap },
    { id: "assistant", label: "AI Assistant", icon: BotMessageSquare },
  ];

  return (
    <div className="w-64 shrink-0 min-h-screen border-r border-[var(--line)] bg-[var(--paper)] flex flex-col">
      <div className="p-5 border-b border-[var(--line)]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--bazaar-green)] flex items-center justify-center text-white font-display font-800 text-xl shadow-md">F</div>
          <div>
            <div className="font-display font-800 text-lg leading-tight text-[var(--ink)]">ForecastIQ</div>
            <div className="text-[11px] text-[var(--ink-soft)] font-mono">demand & inventory advisor</div>
          </div>
        </div>
      </div>

      {user && (
        <div className="px-5 py-3 border-b border-[var(--line)] bg-[#F0EBDA]/40 flex items-center justify-between">
          <div className="flex items-center gap-2 overflow-hidden">
            <UserCheck className="w-4 h-4 text-[var(--bazaar-green)] shrink-0" />
            <div className="truncate">
              <div className="text-xs font-bold truncate">{user.username}</div>
              <div className="text-[10px] text-[var(--ink-soft)] font-mono truncate">{user.email}</div>
            </div>
          </div>
          <button
            onClick={onLogout}
            title="Sign out"
            className="p-1 rounded hover:bg-rose-100 text-rose-800 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      )}

      {shop && (
        <div className="px-5 py-3.5 border-b border-[var(--line)] bg-[#FAF7EF]/60">
          <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase text-[var(--ink-soft)]">
            <Store className="w-3.5 h-3.5" /> Active Shop
          </div>
          <div className="font-semibold text-sm mt-0.5">{shop.name}</div>
          <div className="text-xs text-[var(--ink-soft)]">{shop.shop_type} · {shop.location}</div>
        </div>
      )}

      <div className="p-3 flex-1 flex flex-col gap-1">
        {items.map(it => {
          const Icon = it.icon;
          return (
            <div
              key={it.id}
              className={`nav-item ${page === it.id ? "active" : ""}`}
              onClick={() => setPage(it.id)}
            >
              <Icon className="w-4.5 h-4.5" />
              {it.label}
            </div>
          );
        })}
      </div>

      <div className="p-4 text-[11px] text-[var(--ink-soft)] border-t border-[var(--line)] font-mono bg-[#FAF7EF]">
        Lead time updates daily · SQLite Live Sync
      </div>
    </div>
  );
}

function ChartInsight({ text }) {
  if (!text) return null;
  return (
    <div className="mt-4 p-4 rounded-xl bg-[#F0EBDA] border border-[var(--line)] text-sm shadow-sm">
      <div className="font-mono text-[11px] uppercase tracking-wide text-[var(--bazaar-green-dark)] font-bold mb-1 flex items-center gap-1">
        <BotMessageSquare className="w-3.5 h-3.5" /> What this chart tells you
      </div>
      <div className="text-[var(--ink)] leading-relaxed">{text}</div>
    </div>
  );
}

// ---------------- DASHBOARD ----------------
function Dashboard({ shop, onNavigate }) {
  const [data, setData] = useState(null);
  const [timeframe, setTimeframe] = useState("total"); // "1week" | "1month" | "3months" | "1year" | "total"
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(() => {
    if (!shop) return;
    setLoading(true);
    api.get(`/api/dashboard`, { params: { shop_id: shop.id, timeframe: timeframe } })
      .then(res => setData(res.data))
      .catch(err => console.error("Error loading dashboard", err))
      .finally(() => setLoading(false));
  }, [shop, timeframe]);

  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  if (loading) return <div className="p-8 text-[var(--ink-soft)] font-mono">Loading shop summary…</div>;
  if (!data) return <div className="p-8 text-red-600 font-mono">Could not load dashboard data.</div>;

  const barData = data.forecasts_by_product.map(p => ({
    name: p.product_name,
    demand: p.expected_demand_7d
  }));

  return (
    <div className="fade-in">
      <div className="mb-6 flex justify-between items-end">
        <div>
          <h1 className="font-display text-2xl font-800 mb-1">Shop Summary</h1>
          <p className="text-[var(--ink-soft)] text-sm">Real-time revenue, net profit, stock, and 7-day automated outlook.</p>
        </div>

        <div className="flex items-center gap-3">
          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Time Range</label>
            <select
              className="w-40 font-semibold"
              value={timeframe}
              onChange={e => setTimeframe(e.target.value)}
            >
              <option value="1week">1 Week (Last 7d)</option>
              <option value="1month">1 Month (30d)</option>
              <option value="3months">3 Months</option>
              <option value="1year">1 Year</option>
              <option value="total">Total (All-Time)</option>
            </select>
          </div>

          <button className="btn-primary flex items-center gap-2 text-xs self-end mb-0.5" onClick={() => onNavigate("products")}>
            <ShoppingCart className="w-4 h-4" /> Record Sale / Update Stock
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-7 gap-4 mb-8">
        <KpiCard label={`Revenue (${timeframe})`} value={`₹${data.kpis.total_revenue || 0}`} accent="var(--bazaar-green)" />
        <KpiCard label={`Net Profit (${timeframe})`} value={`₹${data.kpis.total_profit || 0}`} accent="#047857" />
        <KpiCard label="Products" value={data.kpis.products} />
        <KpiCard label="Stockout Risks" value={data.kpis.stockout_risks} accent="var(--risk-high)" onClick={() => onNavigate("inventory", "stockout")} />
        <KpiCard label="Overstock Risks" value={data.kpis.overstock_risks} accent="var(--risk-med)" onClick={() => onNavigate("inventory", "overstock")} />
        <KpiCard label="To Reorder" value={data.kpis.products_to_reorder} accent="var(--bazaar-green)" onClick={() => onNavigate("inventory", "reorder")} />
        <KpiCard label="Demand (7d)" value={`${data.kpis.expected_demand_7d} u`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="ledger-card p-5">
          <h3 className="font-display font-700 mb-4 text-base">Top Products by Forecast Demand (7d)</h3>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={barData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={60} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="demand" fill="var(--bazaar-green)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="ledger-card p-5">
          <h3 className="font-display font-700 mb-4 text-base">Inventory Alerts</h3>
          <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
            {data.alerts.length === 0 && (
              <div className="text-sm text-[var(--ink-soft)] py-4 text-center">No active alerts — inventory levels are healthy.</div>
            )}
            {data.alerts.map((a, i) => (
              <div key={i} className="flex items-center justify-between border border-[var(--line)] rounded-xl p-3 bg-[var(--paper)]">
                <div>
                  <div className="font-semibold text-sm">{a.product}</div>
                  <div className="text-xs text-[var(--ink-soft)]">{a.type === "STOCKOUT" ? "Stockout risk" : "Overstock risk"}</div>
                </div>
                <RiskStamp level={a.level} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------- PRODUCTS & LIVE STOCK ----------------
function Products({ shop, onChanged }) {
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({
    name: "", category: "Dairy", selling_price: "", cost_price: "",
    current_stock: "", minimum_stock: "", supplier_lead_time_days: 3,
  });
  const [saving, setSaving] = useState(false);
  const [productFormMessage, setProductFormMessage] = useState("");

  // Quick action state
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [quickActionProduct, setQuickActionProduct] = useState(null); // Modal Target
  const [saleUnits, setSaleUnits] = useState("");
  const [addStockUnits, setAddStockUnits] = useState("");
  const [leadTimeDaysInput, setLeadTimeDaysInput] = useState("");
  const [actionMessage, setActionMessage] = useState(null);

  useEffect(() => {
    if (actionMessage?.type !== "success") return;
    const timer = window.setTimeout(() => setActionMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [actionMessage]);

  useEffect(() => {
    if (productFormMessage !== "Product added successfully.") return;
    const timer = window.setTimeout(() => setProductFormMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [productFormMessage]);

  const load = useCallback(() => {
    if (!shop) return;
    api.get(`/api/products`, { params: { shop_id: shop.id } }).then(res => {
      setProducts(res.data);
      if (res.data.length > 0 && !selectedProductId) {
        setSelectedProductId(res.data[0].id);
      }
    });
  }, [shop, selectedProductId]);

  useEffect(() => { load(); }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setProductFormMessage("");
    try {
      await api.post(`/api/products`, {
        shop_id: shop.id, name: form.name, category: form.category,
        selling_price: parseFloat(form.selling_price), cost_price: parseFloat(form.cost_price),
        current_stock: parseFloat(form.current_stock), minimum_stock: parseFloat(form.minimum_stock || 0),
        supplier_lead_time_days: parseInt(form.supplier_lead_time_days || 3),
      });
      setForm({ name: "", category: "Dairy", selling_price: "", cost_price: "", current_stock: "", minimum_stock: "", supplier_lead_time_days: 3 });
      setProductFormMessage("Product added successfully.");
      load();
      if (onChanged) onChanged();
    } catch (err) {
      setProductFormMessage(err.response?.data?.detail || "Unable to add this product. Please try again.");
    } finally { setSaving(false); }
  };

  // Delete product action
  const handleDeleteProduct = async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete ${name}?`)) return;
    try {
      await api.delete(`/api/products/${id}`);
      setActionMessage({ type: "success", text: `Deleted product ${name}.` });
      load();
      if (onChanged) onChanged();
    } catch (err) {
      setActionMessage({ type: "error", text: "Failed to delete product." });
    }
  };

  // Record Sale Action
  const handleRecordSale = async () => {
    if (!selectedProductId || !saleUnits || parseFloat(saleUnits) <= 0) {
      alert("Please enter a valid sold unit quantity");
      return;
    }
    try {
      const res = await api.post(`/api/products/sell`, {
        product_id: selectedProductId,
        units_sold: parseFloat(saleUnits)
      });
      setActionMessage({
        type: "success",
        text: `Sold ${res.data.units_sold} units of ${res.data.name}! Earned ₹${res.data.revenue_earned} revenue. Stock is now ${res.data.current_stock} units.`
      });
      setSaleUnits("");
      load();
      if (onChanged) onChanged();
    } catch (err) {
      setActionMessage({
        type: "error",
        text: err.response?.data?.detail || "Failed to record sale."
      });
    }
  };

  // Add Stock Action
  const handleAddStock = async () => {
    if (!selectedProductId || !addStockUnits || parseFloat(addStockUnits) <= 0) {
      alert("Please enter a valid stock quantity to add");
      return;
    }
    try {
      const res = await api.post(`/api/products/stock`, {
        product_id: selectedProductId,
        add_stock: parseFloat(addStockUnits)
      });
      setActionMessage({
        type: "success",
        text: `Added +${addStockUnits} stock to ${res.data.name}. Updated current stock is now ${res.data.current_stock} units.`
      });
      setAddStockUnits("");
      load();
      if (onChanged) onChanged();
    } catch (err) {
      setActionMessage({
        type: "error",
        text: err.response?.data?.detail || "Failed to update stock."
      });
    }
  };

  // Update Lead Time Action
  const handleUpdateLeadTime = async () => {
    if (!selectedProductId || !leadTimeDaysInput || parseInt(leadTimeDaysInput) <= 0) {
      alert("Please enter a valid lead time in days");
      return;
    }
    try {
      const res = await api.post(`/api/products/lead-time`, {
        product_id: selectedProductId,
        lead_time_days: parseInt(leadTimeDaysInput)
      });
      setActionMessage({
        type: "success",
        text: `Updated supply lead time for ${res.data.name} to ${res.data.supplier_lead_time_days} days. (Decreases daily)`
      });
      setLeadTimeDaysInput("");
      load();
      if (onChanged) onChanged();
    } catch (err) {
      setActionMessage({
        type: "error",
        text: err.response?.data?.detail || "Failed to update lead time."
      });
    }
  };

  const selectedProduct = products.find(p => p.id === selectedProductId);

  return (
    <div className="fade-in">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-800 mb-1">Products & Inventory Operations</h1>
        <p className="text-[var(--ink-soft)] text-sm">Add products, edit prices, record daily sales, update stock, and track supplier lead times (decreases daily).</p>
      </div>

      {actionMessage && (
        <div className={`mb-6 p-4 rounded-xl text-sm font-semibold border ${
          actionMessage.type === "success" ? "bg-emerald-50 text-emerald-900 border-emerald-200" : "bg-rose-50 text-rose-900 border-rose-200"
        }`}>
          {actionMessage.text}
        </div>
      )}

      {/* QUICK ACTION MODAL POPUP */}
      {quickActionProduct && (
        <QuickActionModal
          product={quickActionProduct}
          onClose={() => setQuickActionProduct(null)}
          onSuccess={(msg) => {
            setActionMessage({ type: "success", text: msg });
            load();
            if (onChanged) onChanged();
          }}
          onDelete={() => {
            load();
            if (onChanged) onChanged();
          }}
        />
      )}

      {/* QUICK SALES, REPLENISHMENT, & LEAD TIME CARDS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        {/* RECORD SALE CARD */}
        <div className="ledger-card p-5 border-2 border-[var(--bazaar-green)]">
          <div className="flex items-center gap-2 mb-3">
            <ShoppingCart className="w-5 h-5 text-[var(--bazaar-green)]" />
            <h3 className="font-display font-700 text-base">Record Product Sale</h3>
          </div>
          <p className="text-xs text-[var(--ink-soft)] mb-4">Record units sold. Automatically updates stock, revenue & profit.</p>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Select Product</label>
              <select value={selectedProductId || ""} onChange={e => setSelectedProductId(parseInt(e.target.value))}>
                {products.map(p => (
                  <option key={p.id} value={p.id}>{p.name} (Stock: {p.current_stock} | ₹{p.selling_price})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Quantity Sold (Units)</label>
              <input type="number" step="1" value={saleUnits} onChange={e => setSaleUnits(e.target.value)} placeholder="e.g. 5" />
            </div>
            {selectedProduct && saleUnits > 0 && (
              <div className="text-xs font-mono text-emerald-700 bg-emerald-50 p-2 rounded">
                Est. Revenue: <span className="font-bold">₹{(parseFloat(saleUnits) * selectedProduct.selling_price).toFixed(2)}</span> | Profit: <span className="font-bold font-mono">₹{(parseFloat(saleUnits) * (selectedProduct.selling_price - selectedProduct.cost_price)).toFixed(2)}</span>
              </div>
            )}
            <button className="btn-primary w-full" onClick={handleRecordSale}>
              Record Sale & Revenue
            </button>
          </div>
        </div>

        {/* ADD / REPLENISH STOCK CARD */}
        <div className="ledger-card p-5 border-2 border-[var(--turmeric)]">
          <div className="flex items-center gap-2 mb-3">
            <PlusCircle className="w-5 h-5 text-[var(--turmeric)]" />
            <h3 className="font-display font-700 text-base">Replenish Stock</h3>
          </div>
          <p className="text-xs text-[var(--ink-soft)] mb-4">Received supplier shipment? Add stock directly to an existing product.</p>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Select Product</label>
              <select value={selectedProductId || ""} onChange={e => setSelectedProductId(parseInt(e.target.value))}>
                {products.map(p => (
                  <option key={p.id} value={p.id}>{p.name} (Current Stock: {p.current_stock})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Units to Add (+)</label>
              <input type="number" step="1" value={addStockUnits} onChange={e => setAddStockUnits(e.target.value)} placeholder="e.g. 50" />
            </div>
            <button className="btn-secondary w-full" onClick={handleAddStock}>
              Update & Add Stock
            </button>
          </div>
        </div>

        {/* UPDATE LEAD TIME CARD */}
        <div className="ledger-card p-5 border-2 border-indigo-200">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="w-5 h-5 text-indigo-700" />
            <h3 className="font-display font-700 text-base">Supplier Lead Time</h3>
          </div>
          <p className="text-xs text-[var(--ink-soft)] mb-4">Update supplier lead time (days). Decreases automatically day-by-day.</p>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Select Product</label>
              <select value={selectedProductId || ""} onChange={e => setSelectedProductId(parseInt(e.target.value))}>
                {products.map(p => (
                  <option key={p.id} value={p.id}>{p.name} (Lead Time: {p.supplier_lead_time_days} days)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Lead Time (Days)</label>
              <input type="number" step="1" value={leadTimeDaysInput} onChange={e => setLeadTimeDaysInput(e.target.value)} placeholder="e.g. 3" />
            </div>
            <button className="btn-secondary w-full border-indigo-300 text-indigo-950 hover:border-indigo-600" onClick={handleUpdateLeadTime}>
              Set Lead Time Days
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ADD PRODUCT FORM */}
        <div className="ledger-card p-5 lg:col-span-1 h-fit">
          <h3 className="font-display font-700 mb-4 text-base flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-[var(--bazaar-green)]" /> Add New Product
          </h3>
          <form onSubmit={submit} className="space-y-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)]">Product Name</label>
              <input required value={form.name} onChange={e => {
                setForm({...form, name: e.target.value});
                setProductFormMessage("");
              }} placeholder="e.g. Cooking Oil 1L" />
            </div>
            {productFormMessage && (
              <p
                className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                  productFormMessage === "Product added successfully."
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-rose-200 bg-rose-50 text-rose-900"
                }`}
                role="alert"
              >
                {productFormMessage}
              </p>
            )}
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Category</label>
              <select
                value={form.category}
                onChange={e => setForm({...form, category: e.target.value})}
              >
                {CATEGORIES.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-mono uppercase text-[var(--ink-soft)]">Selling Price (₹)</label>
                <input required type="number" step="0.01" value={form.selling_price} onChange={e => setForm({...form, selling_price: e.target.value})} />
              </div>
              <div>
                <label className="text-xs font-mono uppercase text-[var(--ink-soft)]">Cost Price (₹)</label>
                <input required type="number" step="0.01" value={form.cost_price} onChange={e => setForm({...form, cost_price: e.target.value})} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-mono uppercase text-[var(--ink-soft)]">Current Stock</label>
                <input required type="number" value={form.current_stock} onChange={e => setForm({...form, current_stock: e.target.value})} />
              </div>
              <div>
                <label className="text-xs font-mono uppercase text-[var(--ink-soft)]">Minimum Stock</label>
                <input type="number" value={form.minimum_stock} onChange={e => setForm({...form, minimum_stock: e.target.value})} />
              </div>
            </div>
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)]">Supplier Lead Time (Days)</label>
              <input type="number" value={form.supplier_lead_time_days} onChange={e => setForm({...form, supplier_lead_time_days: e.target.value})} />
            </div>
            <button className="btn-primary w-full mt-2" disabled={saving}>
              {saving ? "Saving…" : "Add Product"}
            </button>
          </form>
        </div>

        {/* PRODUCTS CATALOG TABLE WITH INTERACTIVE QUICK ACTION & DELETE */}
        <div className="lg:col-span-2 ledger-card p-5">
          <h3 className="font-display font-700 mb-4 text-base">Active Store Products ({products.length})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-mono uppercase text-[var(--ink-soft)] border-b border-[var(--line)]">
                  <th className="py-2.5 pr-3">Product</th>
                  <th className="pr-3">Category</th>
                  <th className="pr-3">Sell Price</th>
                  <th className="pr-3">Cost Price</th>
                  <th className="pr-3">Stock</th>
                  <th className="pr-3">Lead Time</th>
                  <th className="pr-3">Quick Actions</th>
                  <th className="pr-3">Delete</th>
                </tr>
              </thead>
              <tbody>
                {products.map(p => (
                  <tr key={p.id} className="border-b border-[var(--line)] last:border-0 hover:bg-[#FAF7EF]/40">
                    <td className="py-3 pr-3 font-semibold">{p.name}</td>
                    <td className="pr-3 text-[var(--ink-soft)]">
                      <span className="text-xs px-2 py-0.5 rounded-md bg-[#FAF7EF] border border-[var(--line)] font-medium">
                        {p.category}
                      </span>
                    </td>
                    <td className="pr-3 font-mono font-bold text-emerald-800">₹{p.selling_price}</td>
                    <td className="pr-3 font-mono text-[var(--ink-soft)]">₹{p.cost_price}</td>
                    <td className="pr-3 font-mono font-bold">{p.current_stock}</td>
                    <td className="pr-3 font-mono">
                      <span className="inline-flex items-center gap-1 text-xs bg-indigo-50 text-indigo-900 border border-indigo-200 px-2 py-0.5 rounded-full font-bold">
                        <Clock className="w-3 h-3 text-indigo-600" /> {p.supplier_lead_time_days}d
                      </span>
                    </td>
                    <td className="pr-3">
                      <button
                        className="text-xs px-3 py-1.5 rounded-lg bg-[var(--bazaar-green)] text-white font-semibold cursor-pointer hover:bg-[var(--bazaar-green-dark)] shadow-xs transition-all flex items-center gap-1"
                        onClick={() => {
                          setSelectedProductId(p.id);
                          setQuickActionProduct(p);
                        }}
                      >
                        <ZapIcon className="w-3.5 h-3.5 text-[var(--turmeric)]" /> ⚡ Quick Action
                      </button>
                    </td>
                    <td className="pr-3">
                      <button
                        title="Delete product"
                        className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-100 hover:text-rose-900 cursor-pointer transition-colors"
                        onClick={() => handleDeleteProduct(p.id, p.name)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------- SALES HISTORY ----------------
function SalesHistory({ shop }) {
  const [report, setReport] = useState({ products: [], categories: [], totals: { units_sold: 0, revenue: 0, profit: 0 } });
  const [range, setRange] = useState("month");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!shop) return;
    setLoading(true);
    api.get(`/api/sales-report`, {
      params: { shop_id: shop.id, range, search, category, ...(range === "custom" ? { start_date: startDate, end_date: endDate } : {}) }
    })
      .then(res => setReport(res.data))
      .catch(err => console.error("Unable to load sales report", err))
      .finally(() => setLoading(false));
  }, [shop, range, search, category, startDate, endDate]);

  const categories = report.categories || [];

  return (
    <div className="fade-in">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-800 mb-1">Sales & Revenue History</h1>
        <p className="text-[var(--ink-soft)] text-sm">Track units sold, revenue, profit, and margin by product for the period you choose.</p>
      </div>

      <div className="ledger-card p-5 mb-6">
        <div className="flex flex-col lg:flex-row lg:items-end gap-4">
          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-2">Date range</label>
            <div className="flex flex-wrap gap-2">
              {[ ["today", "Today"], ["week", "Last 7 days"], ["month", "Last 30 days"], ["custom", "Custom"] ].map(([value, label]) => (
                <button key={value} type="button" onClick={() => setRange(value)} className={range === value ? "btn-primary text-xs" : "btn-secondary text-xs"}>{label}</button>
              ))}
            </div>
          </div>
          {range === "custom" && (
            <div className="flex gap-2">
              <div><label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">From</label><input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} /></div>
              <div><label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">To</label><input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} /></div>
            </div>
          )}
          <div className="lg:ml-auto flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
            <input className="sm:w-52" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search product" />
            <select className="sm:w-44" value={category} onChange={e => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {categories.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <KpiCard label="Units Sold" value={report.totals.units_sold} />
        <KpiCard label="Revenue" value={`₹${report.totals.revenue.toFixed(2)}`} accent="var(--bazaar-green)" />
        <KpiCard label="Profit" value={`₹${report.totals.profit.toFixed(2)}`} accent="#047857" />
      </div>

      <div className="ledger-card p-5">
        <h3 className="font-display font-700 mb-4 text-base">Product Sales Breakdown</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-mono uppercase text-[var(--ink-soft)] border-b border-[var(--line)]">
                <th className="py-2.5 pr-4">Product</th>
                <th className="pr-4">Category</th>
                <th className="pr-4">Units Sold</th>
                <th className="pr-4">Revenue</th>
                <th className="pr-4">Profit</th>
                <th className="pr-4">Margin</th>
              </tr>
            </thead>
            <tbody>
              {report.products.map(product => (
                <tr key={product.product_id} className="border-b border-[var(--line)] last:border-0">
                  <td className="py-3 pr-4 font-semibold">{product.product_name}</td>
                  <td className="pr-4 text-[var(--ink-soft)]">{product.category}</td>
                  <td className="pr-4 font-mono font-bold">{product.units_sold}</td>
                  <td className="pr-4 font-mono text-emerald-800">₹{product.revenue.toFixed(2)}</td>
                  <td className="pr-4 font-mono text-emerald-800">₹{product.profit.toFixed(2)}</td>
                  <td className="pr-4 font-mono font-bold">{product.margin_pct}%</td>
                </tr>
              ))}
              {!loading && report.products.length === 0 && (
                <tr><td colSpan="6" className="py-8 text-center text-[var(--ink-soft)]">No products match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ---------------- FORECAST ----------------
function Forecast({ shop }) {
  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState(null);
  const [productSearch, setProductSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [horizon, setHorizon] = useState(7);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!shop) return;
    api.get(`/api/products`, { params: { shop_id: shop.id } }).then(res => {
      setProducts(res.data);
      if (res.data.length) setProductId(res.data[0].id);
    });
  }, [shop]);

  const runForecast = useCallback(() => {
    if (!productId) return;
    setLoading(true);
    api.post(`/api/forecast`, { product_id: productId, horizon_days: horizon })
      .then(res => setResult(res.data))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, [productId, horizon]);

  useEffect(() => { runForecast(); }, [runForecast]);

  const product = products.find(p => p.id === productId);
  const categories = [...new Set(products.map(p => p.category))].sort();
  const filteredProducts = products.filter(p => (
    (!categoryFilter || p.category === categoryFilter)
    && p.name.toLowerCase().includes(productSearch.trim().toLowerCase())
  ));
  const modelMape = result ? Number(result.forecast.model_metrics.mape || 0) : 0;
  const errorRate = modelMape / 100;
  const chartData = result ? [
    ...result.forecast.historical.map((h, index, history) => ({
      date: h.date,
      actual: h.actual_units,
      forecast: index === history.length - 1 ? h.actual_units : null,
    })),
    ...result.forecast.daily_forecast.map(f => ({
      date: f.date,
      actual: null,
      forecast: f.predicted_units,
      lower: Math.max(0, Math.round(f.predicted_units * (1 - errorRate))),
      upper: Math.round(f.predicted_units * (1 + errorRate)),
      confidenceBand: [
        Math.max(0, Math.round(f.predicted_units * (1 - errorRate))),
        Math.round(f.predicted_units * (1 + errorRate)),
      ],
    })),
  ] : [];
  const forecastStartDate = result?.forecast.daily_forecast[0]?.date;
  const stockCoverDays = result && result.forecast.avg_daily_demand > 0
    ? Math.floor(product.current_stock / result.forecast.avg_daily_demand)
    : 0;
  const nextSevenDays = result ? result.forecast.daily_forecast.slice(0, 7) : [];

  return (
    <div className="fade-in">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-800 mb-1">Demand Forecast</h1>
        <p className="text-[var(--ink-soft)] text-sm">Plan stock with demand, confidence range, and reorder timing in one place.</p>
      </div>

      <div className="ledger-card p-4 mb-6 flex flex-wrap items-end gap-4">
        <div>
          <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Search product</label>
          <input className="w-56" value={productSearch} onChange={e => setProductSearch(e.target.value)} placeholder="Type a product name" />
        </div>
        <div>
          <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Category</label>
          <select className="w-48" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
            <option value="">All categories</option>
            {categories.map(category => <option key={category} value={category}>{category}</option>)}
          </select>
        </div>
        <span className="text-xs font-mono text-[var(--ink-soft)] self-center">{filteredProducts.length} products found</span>
      </div>

      <div className="flex flex-wrap items-center gap-4 mb-6">
        <div>
          <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Product</label>
          <select className="w-64" value={productId || ""} onChange={e => setProductId(parseInt(e.target.value))}>
            {filteredProducts.length === 0 && <option value="">No matching products</option>}
            {filteredProducts.map(p => <option key={p.id} value={p.id}>{p.name} — {p.category}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Forecast Horizon</label>
          <select className="w-48" value={horizon} onChange={e => setHorizon(parseInt(e.target.value))}>
            <option value={7}>7 Days</option>
            <option value={14}>14 Days</option>
            <option value={30}>30 Days</option>
            <option value={90}>3 Months</option>
          </select>
        </div>
        <div className="self-end">
          <button className="btn-secondary flex items-center gap-2" onClick={runForecast} disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Calculating…" : "Refresh Forecast"}
          </button>
        </div>
      </div>

      {result && product && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
            <KpiCard label="Expected Demand" value={`${result.forecast.expected_demand} units`} accent="var(--bazaar-green)" />
            <KpiCard label="Current Stock" value={`${product.current_stock} units`} />
            <KpiCard label="Daily Average" value={`${result.forecast.avg_daily_demand} units`} />
            <KpiCard label="Stock Cover" value={`${stockCoverDays} days`} accent={stockCoverDays < product.supplier_lead_time_days ? "var(--risk-high)" : "var(--ink)"} />
            <div className="ledger-card tag-corner p-5">
              <div className="text-xs font-mono uppercase tracking-wide text-[var(--ink-soft)] mb-2">Stockout Risk</div>
              <RiskStamp level={result.analysis.stockout_risk} />
            </div>
          </div>

          <div className="ledger-card p-5 mb-6">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display font-700 text-base">Sales History & Future Demand</h3>
              <div className="hidden">
                Model MAE: <span className="font-bold text-[var(--ink)]">{result.forecast.model_metrics.mae} units</span> · MAPE: <span className="font-bold text-[var(--ink)]">{result.forecast.model_metrics.mape}%</span>
              </div>
              <span title={`Technical detail: MAE ${result.forecast.model_metrics.mae} units; MAPE ${result.forecast.model_metrics.mape}%`} className="text-xs font-mono text-[var(--ink-soft)] cursor-help border-b border-dotted border-[var(--ink-soft)]">Typically accurate within ~{Math.round(modelMape)}%</span>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 mb-4 text-xs text-[var(--ink-soft)]">
              <span><span className="inline-block w-5 border-t-2 border-[#625F55] align-middle mr-1" /> Past sales</span>
              <span><span className="inline-block w-5 border-t-[3px] border-[var(--bazaar-green)] align-middle mr-1" /> Expected daily demand</span>
              <span><span className="inline-block w-5 h-2 bg-[#E9C46A]/35 border border-[#E9C46A] align-middle mr-1" /> Likely demand range</span>
              <span className="font-medium">The dashed line marks where the forecast starts.</span>
            </div>
            <ResponsiveContainer width="100%" height={320}>
              <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} interval={Math.max(0, Math.ceil(chartData.length / 6) - 1)} tickFormatter={date => date.slice(5)} />
                <YAxis tick={{ fontSize: 11 }} label={{ value: "Units per day", angle: -90, position: "insideLeft", style: { fontSize: 11, fill: "#6B675D" } }} />
                <Tooltip labelFormatter={date => `Date: ${date}`} formatter={(value, name) => name === "Likely range" ? [`${value[0]}–${value[1]} units`, name] : [`${value} units`, name]} />
                <ReferenceLine x={forecastStartDate} stroke="var(--ink)" strokeDasharray="4 4" label={{ value: "Forecast starts", position: "insideTopRight", fontSize: 11, fill: "#4A463D" }} />
                <Area type="monotone" dataKey="confidenceBand" name="Likely range" stroke="none" fill="#E9C46A" fillOpacity={0.3} legendType="none" connectNulls />
                <Line type="monotone" dataKey="actual" name="Past sales" stroke="#625F55" strokeWidth={2.5} dot={false} connectNulls />
                <Line type="monotone" dataKey="forecast" name="Expected demand" stroke="var(--bazaar-green)" strokeWidth={2.5} dot={false} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
            <ChartInsight text={result.ai_insight} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="ledger-card p-5">
              <h3 className="font-display font-700 mb-2 text-base">Smart Reorder Recommendation</h3>
              <div className="font-display text-3xl font-800 text-[var(--bazaar-green)] mb-2">
                Order {result.analysis.reorder.recommended_reorder_qty} units
              </div>
              <p className="text-sm text-[var(--ink-soft)] leading-relaxed">{result.analysis.reorder.reason}</p>
            </div>
            <div className="ledger-card p-5">
              <h3 className="font-display font-700 mb-3 text-base">Estimated Business Impact</h3>
              <div className="flex justify-between items-center text-sm py-2 border-b border-[var(--line)]">
                <span className="text-[var(--ink-soft)]">Est. Potential Lost Sales</span>
                <span className="font-semibold font-mono text-[var(--brick)]">₹{result.analysis.lost_sales.potential_lost_revenue}</span>
              </div>
              <div className="flex justify-between items-center text-sm py-2">
                <span className="text-[var(--ink-soft)]">Est. Excess Inventory Cost</span>
                <span className="font-semibold font-mono text-[var(--turmeric)]">₹{result.analysis.excess_cost.potential_excess_cost}</span>
              </div>
            </div>
          </div>

          <div className="ledger-card p-5 mt-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display font-700 text-base">How Much You May Sell Each Day</h3>
                <p className="text-xs text-[var(--ink-soft)] mt-1">Likely demand range is based on the model’s historical error rate.</p>
              </div>
              <span className="text-xs font-mono text-[var(--ink-soft)]">Next 7 days</span>
            </div>
            <div className="overflow-x-auto pb-2"><div className="flex gap-3 min-w-max">
              {nextSevenDays.map((day, index) => {
                const low = Math.max(0, Math.round(day.predicted_units * (1 - errorRate)));
                const high = Math.round(day.predicted_units * (1 + errorRate));
                const date = new Date(`${day.date}T00:00:00`);
                const dayLabel = index === 0 ? "Tomorrow" : date.toLocaleDateString(undefined, { weekday: "short" });
                const dateLabel = date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
                return (
                  <div key={day.date} className="w-36 shrink-0 rounded-xl border border-[var(--line)] bg-[#FAF7EF] p-3">
                    <div className="text-xs font-semibold">{dayLabel}</div>
                    <div className="text-[10px] font-mono text-[var(--ink-soft)]">{dateLabel}</div>
                    <div className="mt-3 text-[10px] uppercase font-mono text-[var(--ink-soft)]">Expected sales</div>
                    <div className="font-display text-2xl font-800 text-[var(--bazaar-green)]">{day.predicted_units} <span className="text-xs font-sans text-[var(--ink-soft)]">units</span></div>
                    <div className="text-[10px] text-[var(--ink-soft)]">likely {low}–{high} units</div>
                  </div>
                );
              })}
            </div></div>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------- INVENTORY ADVISOR ----------------
function Inventory({ shop, riskFilter }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!shop) return;
    setLoading(true);
    api.get(`/api/inventory/risks`, { params: { shop_id: shop.id } })
      .then(res => setRows(res.data))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, [shop]);

  if (loading) return <div className="p-8 text-[var(--ink-soft)] font-mono">Analyzing inventory risks…</div>;

  const filteredRows = rows.filter(r => {
    if (riskFilter === "stockout") return ["HIGH", "MEDIUM"].includes(r.stockout_risk);
    if (riskFilter === "overstock") return ["HIGH", "MEDIUM"].includes(r.overstock_risk);
    if (riskFilter === "reorder") return r.reorder.recommended_reorder_qty > 0;
    return true;
  });
  const filterLabel = riskFilter === "stockout"
    ? "Stockout-risk products"
    : riskFilter === "overstock"
      ? "Overstock-risk products"
      : riskFilter === "reorder"
        ? "Products to reorder"
        : "All products";

  const histData = filteredRows.map(r => ({
    name: r.product_name,
    stock: r.current_stock,
    demand: r.expected_demand
  }));

  return (
    <div className="fade-in">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-800 mb-1">Smart Inventory Advisor</h1>
        <p className="text-[var(--ink-soft)] text-sm">{filterLabel} across the 7-day forecast horizon.</p>
      </div>

      <div className="ledger-card p-5 mb-6">
        <h3 className="font-display font-700 mb-4 text-base">Current Stock vs Forecast Demand</h3>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={histData}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={60} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            <Bar dataKey="stock" name="Current Stock" fill="var(--turmeric)" radius={[4, 4, 0, 0]} />
            <Bar dataKey="demand" name="Forecast Demand (7d)" fill="var(--bazaar-green)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="ledger-card p-5 overflow-x-auto">
        <h3 className="font-display font-700 mb-4 text-base">Risk & Reorder Breakdown — {filterLabel}</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-mono uppercase text-[var(--ink-soft)] border-b border-[var(--line)]">
              <th className="py-2.5 pr-3">Product</th>
              <th className="pr-3">Current Stock</th>
              <th className="pr-3">Demand (7d)</th>
              <th className="pr-3">Stockout Risk</th>
              <th className="pr-3">Overstock Risk</th>
              <th className="pr-3">Lost Sales (₹)</th>
              <th className="pr-3">Excess Cost (₹)</th>
              <th className="pr-3">Reorder Qty</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map(r => (
              <tr key={r.product_id} className="border-b border-[var(--line)] last:border-0 hover:bg-[#FAF7EF]/40">
                <td className="py-3 pr-3 font-semibold">{r.product_name}</td>
                <td className="pr-3 font-mono">{r.current_stock}</td>
                <td className="pr-3 font-mono">{r.expected_demand}</td>
                <td className="pr-3"><RiskStamp level={r.stockout_risk} /></td>
                <td className="pr-3"><RiskStamp level={r.overstock_risk} /></td>
                <td className="pr-3 font-mono text-[var(--brick)]">₹{r.lost_sales.potential_lost_revenue}</td>
                <td className="pr-3 font-mono text-[var(--turmeric)]">₹{r.excess_cost.potential_excess_cost}</td>
                <td className="pr-3 font-bold font-mono text-[var(--bazaar-green)]">{r.reorder.recommended_reorder_qty} units</td>
              </tr>
            ))}
            {filteredRows.length === 0 && (
              <tr>
                <td colSpan="8" className="py-6 text-center text-[var(--ink-soft)]">No products match this risk filter.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------- WHAT-IF ----------------
function WhatIf({ shop }) {
  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState(null);
  const [priceChange, setPriceChange] = useState(0);
  const [promo, setPromo] = useState(false);
  const [discount, setDiscount] = useState(10);
  const [event, setEvent] = useState(false);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const selectedProduct = products.find(product => product.id === productId);
  const presets = [
    { label: "10% price cut", price: -10, promo: false, event: false },
    { label: "Festival offer", price: 0, promo: true, discount: 15, event: true },
    { label: "5% price rise", price: 5, promo: false, event: false },
  ];
  const applyPreset = (preset) => {
    setPriceChange(preset.price);
    setPromo(preset.promo);
    setDiscount(preset.discount || 10);
    setEvent(preset.event);
  };

  useEffect(() => {
    if (!shop) return;
    api.get(`/api/products`, { params: { shop_id: shop.id } }).then(res => {
      setProducts(res.data);
      if (res.data.length) setProductId(res.data[0].id);
    });
  }, [shop]);

  const simulate = () => {
    if (!productId) return;
    setLoading(true);
    api.post(`/api/simulate`, {
      product_id: productId, horizon_days: 7, price_change_pct: priceChange,
      promotion_active: promo, promotion_discount_pct: promo ? discount : 0, event_active: event,
    }).then(res => setResult(res.data))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  };

  return (
    <div className="fade-in">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-800 mb-1">What-if Scenario Simulator</h1>
        <p className="text-[var(--ink-soft)] text-sm">Test a business decision before you make it: compare demand, stock risk, and reorder needs.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="ledger-card p-5 h-fit space-y-4">
          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Select Product</label>
            <select value={productId || ""} onChange={e => setProductId(parseInt(e.target.value))}>
              {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-2">Quick scenarios</label>
            <div className="flex flex-wrap gap-2">
              {presets.map(preset => <button key={preset.label} type="button" className="text-xs px-3 py-1.5 rounded-full border border-[var(--line)] hover:border-[var(--bazaar-green)] hover:text-[var(--bazaar-green)] transition-colors" onClick={() => applyPreset(preset)}>{preset.label}</button>)}
            </div>
          </div>
          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Price Change (%)</label>
            <input type="number" value={priceChange} onChange={e => setPriceChange(parseFloat(e.target.value) || 0)} placeholder="e.g. -10" />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <input type="checkbox" id="promo-cb" className="w-4 h-4" checked={promo} onChange={e => setPromo(e.target.checked)} style={{ width: "auto" }} />
            <label htmlFor="promo-cb" className="text-sm font-semibold cursor-pointer">Promotion Active</label>
          </div>
          {promo && (
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Discount %</label>
              <input type="number" value={discount} onChange={e => setDiscount(parseFloat(e.target.value) || 0)} />
            </div>
          )}
          <div className="flex items-center gap-2 pt-1">
            <input type="checkbox" id="event-cb" className="w-4 h-4" checked={event} onChange={e => setEvent(e.target.checked)} style={{ width: "auto" }} />
            <label htmlFor="event-cb" className="text-sm font-semibold cursor-pointer">Upcoming Event (e.g. Diwali)</label>
          </div>
          <button className="btn-primary w-full mt-2" onClick={simulate} disabled={loading}>
            {loading ? "Simulating Scenario…" : "Run Simulation"}
          </button>
          {selectedProduct && <p className="text-xs text-[var(--ink-soft)] rounded-lg bg-[#F4F8F5] p-3 border border-[#DCEBE1]">You are testing a 7-day scenario for <span className="font-semibold text-[var(--ink)]">{selectedProduct.name}</span>.</p>}
        </div>

        <div className="lg:col-span-2">
          {result ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="md:col-span-2 ledger-card p-4 bg-[#F4F8F5] border-[#D8EBDD] flex flex-wrap items-center justify-between gap-3">
                <div><div className="text-xs font-mono uppercase text-[var(--ink-soft)]">Decision summary</div><div className="font-semibold mt-1">{result.scenario_forecast.percentage_change >= 0 ? "This scenario increases expected demand." : "This scenario reduces expected demand."}</div></div>
                <span className={`font-display text-2xl font-800 ${result.scenario_forecast.percentage_change >= 0 ? "text-[var(--bazaar-green)]" : "text-[var(--brick)]"}`}>{result.scenario_forecast.percentage_change >= 0 ? "+" : ""}{result.scenario_forecast.percentage_change}%</span>
              </div>
              <div className="ledger-card p-5">
                <div className="text-xs font-mono uppercase text-[var(--ink-soft)] mb-2">Current Baseline Forecast</div>
                <div className="font-display text-3xl font-800 mb-2">{result.current_forecast.expected_demand} units</div>
                <div className="mb-3"><RiskStamp level={result.current_forecast.stockout_risk} /></div>
                <div className="text-sm text-[var(--ink-soft)]">
                  Reorder: <span className="font-semibold text-[var(--ink)]">{result.current_forecast.recommended_reorder_qty} units</span>
                </div>
              </div>

              <div className="ledger-card p-5 border-2 border-[var(--bazaar-green)]">
                <div className="text-xs font-mono uppercase text-[var(--ink-soft)] mb-2">Simulated Scenario Forecast</div>
                <div className="font-display text-3xl font-800 mb-2 text-[var(--bazaar-green)]">
                  {result.scenario_forecast.expected_demand} units
                  <span className="text-sm ml-2 font-mono" style={{ color: result.scenario_forecast.percentage_change >= 0 ? "var(--bazaar-green)" : "var(--brick)" }}>
                    ({result.scenario_forecast.percentage_change >= 0 ? "+" : ""}{result.scenario_forecast.percentage_change}%)
                  </span>
                </div>
                <div className="mb-3"><RiskStamp level={result.scenario_forecast.stockout_risk} /></div>
                <div className="text-sm text-[var(--ink-soft)]">
                  Reorder: <span className="font-semibold text-[var(--ink)]">{result.scenario_forecast.recommended_reorder_qty} units</span>
                </div>
              </div>

              <div className="md:col-span-2 text-xs font-mono text-[var(--ink-soft)] italic bg-[#FAF7EF] p-3 rounded-lg border border-[var(--line)]">
                * {result.label}
              </div>
            </div>
          ) : (
            <div className="ledger-card p-12 text-center text-[var(--ink-soft)] h-full flex flex-col items-center justify-center">
              <Zap className="w-10 h-10 text-[var(--turmeric)] mb-3 opacity-80" />
              <div className="font-display font-700 text-lg text-[var(--ink)] mb-1">No Simulation Active</div>
              <p className="text-sm max-w-sm">Configure price changes, promotion, or festival events on the left and click Run Simulation.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------- AI ASSISTANT ----------------
function Assistant({ shop }) {
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Namaste! I'm your ForecastIQ assistant. Ask me questions like \"Which products should I reorder?\" or \"Why should I reorder Milk?\"" }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const suggestions = [
    "Which products should I reorder?",
    "Which products are at stockout risk?",
    "Which products are overstocked?",
    "Why should I reorder Milk?",
    "What is expected to sell the most?",
  ];

  const send = async (text) => {
    const q = text || input;
    if (!q.trim() || !shop) return;
    setMessages(m => [...m, { role: "user", text: q }]);
    setInput("");
    setLoading(true);
    try {
      const res = await api.post(`/api/ai/chat`, { shop_id: shop.id, message: q });
      setMessages(m => [...m, { role: "assistant", text: res.data.answer }]);
    } catch {
      setMessages(m => [...m, { role: "assistant", text: "Sorry, I couldn't reach the forecasting service." }]);
    } finally { setLoading(false); }
  };

  return (
    <div className="fade-in max-w-3xl">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-800 mb-1">AI Business Assistant</h1>
        <p className="text-[var(--ink-soft)] text-sm">Grounded explanations using real forecast math & store inventory stats.</p>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {suggestions.map((s, i) => (
          <button
            key={i}
            onClick={() => send(s)}
            className="text-xs font-medium px-3.5 py-1.5 rounded-full border border-[var(--line)] hover:border-[var(--bazaar-green)] bg-[var(--paper)] transition-colors cursor-pointer"
          >
            {s}
          </button>
        ))}
      </div>

      <div className="ledger-card p-5 mb-4 h-[420px] overflow-y-auto flex flex-col gap-3">
        {messages.map((m, i) => (
          <div
            key={i}
            className={`max-w-[85%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${
              m.role === "user"
                ? "self-end bg-[var(--bazaar-green)] text-white rounded-br-none"
                : "self-start bg-[#F0EBDA] text-[var(--ink)] rounded-bl-none"
            }`}
          >
            {m.text}
          </div>
        ))}
        {loading && <div className="self-start text-xs text-[var(--ink-soft)] font-mono animate-pulse">thinking…</div>}
      </div>

      <div className="flex gap-2">
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && send()}
          placeholder="Ask about reorder items, stockout risks, or product forecasts…"
        />
        <button className="btn-primary shrink-0" onClick={() => send()}>Send</button>
      </div>
    </div>
  );
}

// ---------------- APP ROOT ----------------
export default function App() {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("forecastiq_user");
    return saved ? JSON.parse(saved) : null;
  });

  const [shop, setShop] = useState(null);
  const [page, setPage] = useState("dashboard");
  const [inventoryRiskFilter, setInventoryRiskFilter] = useState(null);

  const navigateTo = (nextPage, riskFilter = null) => {
    setInventoryRiskFilter(nextPage === "inventory" ? riskFilter : null);
    setPage(nextPage);
  };

  const loadShopDetails = useCallback(async (shopId) => {
    try {
      const res = await api.get(`/api/shop/${shopId}`);
      setShop(res.data);
    } catch {
      const res = await api.get(`/api/shops`);
      if (res.data && res.data.length > 0) setShop(res.data[0]);
    }
  }, []);

  useEffect(() => {
    if (user && user.shop_id) {
      loadShopDetails(user.shop_id);
    }
  }, [user, loadShopDetails]);

  const handleLoginSuccess = (userData) => {
    setUser(userData);
    localStorage.setItem("forecastiq_user", JSON.stringify(userData));
    if (userData.shop_id) {
      loadShopDetails(userData.shop_id);
    }
  };

  const handleLogout = () => {
    setUser(null);
    setShop(null);
    localStorage.removeItem("forecastiq_user");
  };

  if (!user) {
    return <AuthScreen onLoginSuccess={handleLoginSuccess} />;
  }

  const pages = {
    dashboard: <Dashboard shop={shop} onNavigate={navigateTo} />,
    products: <Products shop={shop} onChanged={() => shop && loadShopDetails(shop.id)} />,
    sales: <SalesHistory shop={shop} />,
    forecast: <Forecast shop={shop} />,
    inventory: <Inventory shop={shop} riskFilter={inventoryRiskFilter} />,
    whatif: <WhatIf shop={shop} />,
    assistant: <Assistant shop={shop} />,
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg)] max-lg:flex-col">
      <Sidebar page={page} setPage={navigateTo} shop={shop} user={user} onLogout={handleLogout} />
      <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full overflow-x-hidden flex flex-col min-h-screen">
        {pages[page]}
        <footer className="mt-auto pt-10 pb-2 text-center text-xs text-[var(--ink-soft)]">
          <span className="font-display font-700 text-[var(--ink)]">ForecastIQ</span>
          <span className="mx-2 text-[var(--line)]">•</span>
          © {new Date().getFullYear()} ForecastIQ. All rights reserved.
        </footer>
      </div>
    </div>
  );
}
