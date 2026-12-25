import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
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
  TrendingDown,
  Sparkles,
  Send,
  Bot,
  User,
  Lightbulb,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  Upload,
  Pencil
} from 'lucide-react';

import api from './services/api';
import DailySalesModal from './components/DailySalesModal';
import CsvSalesImportModal from './components/CsvSalesImportModal';

const RISK_COLOR = { LOW: "stamp-low", MEDIUM: "stamp-medium", HIGH: "stamp-high" };

const CATEGORIES = [
  "Bakery",
  "Beverages",
  "Dairy",
  "Frozen Foods",
  "Fruits",
  "Groceries",
  "Household Essentials",
  "Personal Care",
  "Snacks",
  "Vegetables"
];

function formatCompactCurrency(amount) {
  const num = Number(amount || 0);
  const abs = Math.abs(num);
  if (abs >= 1e7) return `₹${(num / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `₹${(num / 1e5).toFixed(2)} L`;
  if (abs >= 1e4) return `₹${(num / 1e3).toFixed(1)}K`;
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function formatExactCurrency(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const CHART_TOOLTIP_STYLE = {
  borderRadius: "14px",
  border: "1px solid #E2E8F0",
  boxShadow: "0 12px 28px rgba(43, 54, 116, 0.12)",
  backgroundColor: "rgba(255, 255, 255, 0.97)",
  fontSize: "12px",
};

function BrandLogo({ size = "md", className = "" }) {
  const dims = size === "lg" ? "w-12 h-12 rounded-2xl" : "w-10 h-10 rounded-xl";
  return (
    <div
      className={`brand-mark ${dims} flex items-center justify-center shrink-0 relative overflow-hidden ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" className="w-full h-full" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="fiqBg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4318FF" />
            <stop offset="60%" stopColor="#5B35FF" />
            <stop offset="100%" stopColor="#7C5CFF" />
          </linearGradient>
          <linearGradient id="fiqLine" x1="8" y1="22" x2="32" y2="9" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#34F5C5" />
            <stop offset="100%" stopColor="#05CD99" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="12" fill="url(#fiqBg)" />
        <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="11.25" stroke="white" strokeOpacity="0.22" strokeWidth="1.5" />
        {/* Ascending demand bars */}
        <rect x="8.5" y="23.5" width="4.5" height="8" rx="1.6" fill="white" fillOpacity="0.38" />
        <rect x="16" y="18.5" width="4.5" height="13" rx="1.6" fill="white" fillOpacity="0.62" />
        <rect x="23.5" y="14" width="4.5" height="17.5" rx="1.6" fill="white" fillOpacity="0.88" />
        {/* Forecast trend line */}
        <path
          d="M8.5 21L16.5 15L22.5 17.5L31 9.5"
          stroke="url(#fiqLine)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Peak node + spark */}
        <circle cx="31" cy="9.5" r="2.6" fill="#05CD99" stroke="white" strokeWidth="1.3" />
      </svg>
    </div>
  );
}

function RiskStamp({ level }) {
  return <span className={`stamp ${RISK_COLOR[level] || "stamp-low"}`}>{level || "LOW"}</span>;
}

function KpiCard({ label, value, accent, onClick, title }) {
  return (
    <button
      type="button"
      title={title}
      className={`ledger-card tag-corner p-4 text-left w-full h-full flex flex-col justify-between gap-2 min-w-0 ${onClick ? "cursor-pointer hover:-translate-y-0.5 hover:shadow-md transition-all" : ""}`}
      onClick={onClick}
      disabled={!onClick}
    >
      <div className="text-[10px] font-mono uppercase tracking-wide text-[var(--ink-soft)] leading-snug">{label}</div>
      <div className="font-display tabular-nums whitespace-nowrap tracking-tight text-[clamp(1.05rem,1.35vw,1.5rem)] font-800 leading-none" style={{ color: accent || "var(--ink)" }}>{value}</div>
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

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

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

  return createPortal(
    <div
      className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 z-50"
      onClick={onClose}
    >
      <div
        className="ledger-card p-6 max-w-md w-full border-2 border-[var(--bazaar-green)] shadow-2xl relative fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute top-4 right-4 z-20 p-1.5 rounded hover:bg-[#F0EBDA] text-[var(--ink-soft)] cursor-pointer"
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
    </div>,
    document.body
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
          <BrandLogo size="lg" className="mx-auto mb-3 shadow-md" />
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
                  placeholder="e.g. FreshBasket Supermarket"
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

// ---------------- UPDATE ACCOUNT & SHOP DETAILS MODAL ----------------
function UpdateDetailsModal({ shop, user, onClose, onSaved }) {
  const [ownerName, setOwnerName] = useState(user?.username || shop?.username || "");
  const [shopName, setShopName] = useState(shop?.name || "");
  const [shopType, setShopType] = useState(shop?.shop_type || "Supermarket");
  const [location, setLocation] = useState(shop?.location || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!shop?.id) return;
    if (!shopName.trim()) {
      setError("Shop name cannot be empty.");
      return;
    }
    if (!ownerName.trim()) {
      setError("Owner name cannot be empty.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await api.put(`/api/shop/${shop.id}`, {
        username: ownerName.trim(),
        name: shopName.trim(),
        shop_type: shopType,
        location: location.trim() || "Local Market",
      });
      onSaved?.(res.data, ownerName.trim());
      onClose?.();
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to update details.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 z-50"
      onClick={onClose}
    >
      <div
        className="ledger-card p-6 max-w-md w-full border-2 border-[var(--brand-primary)] shadow-2xl relative fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute top-4 right-4 z-20 p-1.5 rounded-lg hover:bg-slate-100 text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 mb-1 pr-8">
          <Store className="w-5 h-5 text-[var(--brand-primary)]" />
          <h2 className="font-display font-800 text-lg">Update Details</h2>
        </div>
        <p className="text-xs text-[var(--ink-soft)] mb-4">
          Update your owner name, shop name, store type, and location.
        </p>

        {error && (
          <div className="mb-3 p-3 rounded-lg bg-rose-50 text-rose-900 border border-rose-200 text-xs font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Owner Name</label>
            <input
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="e.g. Store Owner"
            />
          </div>
          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Shop Name</label>
            <input
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="e.g. FreshBasket Supermarket"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Shop Type</label>
              <select value={shopType} onChange={(e) => setShopType(e.target.value)}>
                <option value="Supermarket">Supermarket</option>
                <option value="Kirana">Kirana</option>
                <option value="Grocery">Grocery</option>
                <option value="General Store">General Store</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Location</label>
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Hyderabad"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary text-xs py-2 px-4">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary text-xs py-2 px-5">
              {saving ? "Saving…" : "Save Details"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

// ---------------- SIDEBAR COMPONENT ----------------
function Sidebar({ page, setPage, shop, user, onLogout, onDetailsUpdated }) {
  const [showUpdateModal, setShowUpdateModal] = useState(false);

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
    <div className="app-sidebar w-64 shrink-0 min-h-screen border-r border-[var(--line)] bg-[var(--paper)] flex flex-col">
      {showUpdateModal && shop && (
        <UpdateDetailsModal
          shop={shop}
          user={user}
          onClose={() => setShowUpdateModal(false)}
          onSaved={(updatedShop, updatedUsername) => {
            onDetailsUpdated?.(updatedShop, updatedUsername);
          }}
        />
      )}

      <div className="sidebar-brand p-5 border-b border-[var(--line)]">
        <div className="flex items-center gap-3">
          <BrandLogo size="md" />
          <div>
            <div className="brand-name font-display font-800 text-lg leading-tight text-[var(--ink)]">ForecastIQ</div>
            <div className="text-[11px] text-[var(--ink-soft)] font-mono">demand &amp; inventory advisor</div>
          </div>
        </div>
      </div>

      {user && (
        <div className="sidebar-user px-5 py-3 border-b border-[var(--line)] bg-[#F0EBDA]/40 flex items-center justify-between">
          <div className="flex items-center gap-2 overflow-hidden">
            <UserCheck className="w-4 h-4 text-[var(--bazaar-green)] shrink-0" />
            <div className="truncate">
              <div className="text-xs font-bold truncate">{user.username}</div>
              <div className="text-[10px] text-[var(--ink-soft)] font-mono truncate">Store Owner</div>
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
        <div className="sidebar-shop px-5 py-3.5 border-b border-[var(--line)] bg-[#FAF7EF]/60">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono uppercase text-[var(--ink-soft)]">
            <span className="flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5" /> Active Shop
            </span>
            <button
              type="button"
              onClick={() => setShowUpdateModal(true)}
              title="Update owner & shop details"
              className="p-1 rounded hover:bg-indigo-100/70 text-[var(--ink-soft)] hover:text-[var(--brand-primary)] cursor-pointer transition-colors"
            >
              <Pencil className="w-3 h-3" />
            </button>
          </div>
          <div className="font-semibold text-sm mt-0.5">{shop.name}</div>
          <div className="text-xs text-[var(--ink-soft)]">{shop.shop_type} · {shop.location}</div>
          <button
            type="button"
            onClick={() => setShowUpdateModal(true)}
            className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--brand-primary)] hover:underline cursor-pointer"
          >
            <Pencil className="w-3 h-3" /> Update Details
          </button>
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

    </div>
  );
}

function ChartInsight({ text, productName }) {
  if (!text) return null;
  return (
    <div className="mt-4 p-4 rounded-xl bg-[#F0EBDA] border border-[var(--line)] text-sm shadow-sm">
      <div className="font-mono text-[11px] uppercase tracking-wide text-[var(--bazaar-green-dark)] font-bold mb-1 flex items-center gap-1">
        <BotMessageSquare className="w-3.5 h-3.5" /> What this chart tells you{productName ? ` — ${productName}` : ""}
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
  const [showDailySales, setShowDailySales] = useState(false);
  const [dailySalesDate, setDailySalesDate] = useState(null);
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [syncMessage, setSyncMessage] = useState(null);
  const [syncError, setSyncError] = useState(null);

  const loadDashboard = useCallback(() => {
    if (!shop) return;
    setLoading(true);
    api.get(`/api/dashboard`, { params: { shop_id: shop.id, timeframe: timeframe } })
      .then(res => setData(res.data))
      .catch(err => console.error("Error loading dashboard", err))
      .finally(() => setLoading(false));
  }, [shop, timeframe]);

  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  const handleRegenerateAll = async () => {
    if (!shop) return;
    setRegenerating(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const res = await api.post('/api/forecast/regenerate', {
        shop_id: shop.id,
        horizon_days: 7,
      });
      setSyncMessage(
        `Regenerated 7-day forecasts for ${res.data.regenerated_count} products using completed actual sales up to ${res.data.cutoff_date}.`
      );
      loadDashboard();
    } catch (err) {
      setSyncError(
        err.response?.data?.detail || "Forecast regeneration failed. Existing forecast batch has been preserved."
      );
    } finally {
      setRegenerating(false);
    }
  };

  const openDailySalesForDate = (dateStr) => {
    const firstMissing = data?.sales_status?.missing_dates?.[0]?.date;
    const now = new Date();
    const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    setDailySalesDate(dateStr || firstMissing || data?.sales_status?.today || localToday);
    setShowDailySales(true);
  };

  if (loading && !data) return <div className="p-8 text-[var(--ink-soft)] font-mono">Loading shop summary…</div>;
  if (!data) return <div className="p-8 text-red-600 font-mono">Could not load dashboard data.</div>;

  const salesStatus = data.sales_status || {};
  const forecastStatus = data.forecast_status || {};
  const missingDates = salesStatus.missing_dates || [];
  const lastGenDisplay = forecastStatus.last_forecast_generated_at
    ? new Date(forecastStatus.last_forecast_generated_at).toLocaleString()
    : "Not generated yet";

  const barData = data.forecasts_by_product.slice(0, 7).map(p => ({
    name: p.product_name.length > 14 ? `${p.product_name.slice(0, 12)}…` : p.product_name,
    fullName: p.product_name,
    demand: p.expected_demand_7d,
    sales: p.units_sold || 0
  }));

  return (
    <div className="fade-in">
      {showDailySales && (
        <DailySalesModal
          shop={shop}
          initialDate={dailySalesDate}
          onClose={() => setShowDailySales(false)}
          onSavedAndRefresh={(shouldRegenAll) => {
            if (shouldRegenAll) {
              setShowDailySales(false);
              handleRegenerateAll();
            } else {
              loadDashboard();
            }
          }}
        />
      )}
      {showCsvImport && (
        <CsvSalesImportModal
          shop={shop}
          onClose={() => setShowCsvImport(false)}
          onImportedAndRefresh={(shouldRegenAll) => {
            if (shouldRegenAll) {
              setShowCsvImport(false);
              handleRegenerateAll();
            } else {
              loadDashboard();
            }
          }}
        />
      )}

      <div className="mb-6 flex flex-wrap justify-between items-end gap-3">
        <div>
          <h1 className="font-display text-2xl font-800 mb-1">Shop Summary</h1>
          <p className="text-[var(--ink-soft)] text-sm">Real-time revenue, net profit, stock, and 7-day automated outlook.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-secondary flex items-center gap-1.5 text-xs py-2.5 px-4" onClick={() => openDailySalesForDate(null)}>
            <Calendar className="w-4 h-4 text-[var(--bazaar-green)]" /> Record Sales
          </button>
          <button className="btn-secondary flex items-center gap-1.5 text-xs py-2.5 px-4" onClick={() => setShowCsvImport(true)}>
            <Upload className="w-4 h-4 text-[var(--brand-primary)]" /> Import CSV
          </button>
          <button className="btn-primary flex items-center gap-2 text-xs" onClick={() => onNavigate("products")}>
            <ShoppingCart className="w-4 h-4" /> Record Sale / Update Stock
          </button>
        </div>
      </div>

      {/* Time-filtered Sales & Profit */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
        <div className="ledger-card tag-corner p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] font-mono uppercase tracking-wide text-[var(--ink-soft)]">Sales Time Range</label>
            <span className="text-[10px] font-mono text-[var(--ink-soft)]">Revenue &amp; Profit</span>
          </div>
          <select
            className="font-semibold text-sm"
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
        <KpiCard label={`Revenue (${timeframe})`} value={formatCompactCurrency(data.kpis.total_revenue)} title={formatExactCurrency(data.kpis.total_revenue)} accent="var(--bazaar-green)" />
        <KpiCard label={`Profit (${timeframe})`} value={formatCompactCurrency(data.kpis.total_profit)} title={formatExactCurrency(data.kpis.total_profit)} accent="#047857" />
      </div>

      {/* Live Inventory & 7-Day Forecast KPIs */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 mb-6">
        <KpiCard label="Products" value={Number(data.kpis.products || 0).toLocaleString("en-IN")} />
        <KpiCard label="Stockout Risks" value={data.kpis.stockout_risks} accent="var(--risk-high)" onClick={() => onNavigate("inventory", "stockout")} />
        <KpiCard label="Overstock Risks" value={data.kpis.overstock_risks} accent="var(--risk-med)" onClick={() => onNavigate("inventory", "overstock")} />
        <KpiCard label="To Reorder" value={data.kpis.products_to_reorder} accent="var(--bazaar-green)" onClick={() => onNavigate("inventory", "reorder")} />
        <KpiCard label="Demand (7d)" value={`${Math.round(data.kpis.expected_demand_7d || 0).toLocaleString("en-IN")} u`} title={`${data.kpis.expected_demand_7d} units`} />
      </div>

      {/* Daily Sales & Forecast Freshness Bar */}
      <div className="ledger-card p-4 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <div>
              <div className="text-[10px] font-mono uppercase text-[var(--ink-soft)]">Latest Actual Sales</div>
              <div className="font-mono font-bold text-sm mt-0.5">
                {salesStatus.latest_completed_sales_date || salesStatus.latest_actual_sales_date || "None"}
                {salesStatus.today_status?.status === "in_progress" && (
                  <span className="ml-2 text-[10px] font-normal text-[var(--ink-soft)]">
                    (Today {salesStatus.today}: in progress)
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-[var(--ink-soft)]">Forecast Status</div>
              <div className="mt-0.5 flex items-center gap-2">
                <span className={`stamp ${
                  data.kpis.products === 0
                    ? "stamp-low"
                    : forecastStatus.needs_update
                      ? "stamp-medium"
                      : "stamp-low"
                }`}>
                  {data.kpis.products === 0
                    ? "ADD PRODUCTS"
                    : forecastStatus.needs_update
                      ? "UPDATE NEEDED"
                      : "UP TO DATE"}
                </span>
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-[var(--ink-soft)]">Last Forecast Generated</div>
              <div className="font-mono font-semibold text-xs mt-0.5">{lastGenDisplay}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRegenerateAll}
            disabled={regenerating || data.kpis.products === 0}
            className="btn-secondary text-xs py-2 px-4 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? "animate-spin" : ""}`} />
            {regenerating ? "Regenerating Forecasts…" : "Regenerate Forecasts"}
          </button>
        </div>

        {missingDates.length > 0 && (
          <div className="mt-3 pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-amber-900 flex flex-wrap items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-[var(--turmeric)] shrink-0" />
              <span>
                Actual sales data is missing for{" "}
                <strong>{missingDates.map(m => m.date).join(", ")}</strong>. Update sales to generate more reliable forecasts.
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {missingDates.slice(-4).map(m => (
                <button
                  key={m.date}
                  type="button"
                  onClick={() => openDailySalesForDate(m.date)}
                  className="text-[11px] font-mono px-2 py-0.5 rounded-md border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  + {m.date} ({m.missing_count} missing)
                </button>
              ))}
            </div>
          </div>
        )}

        {syncMessage && (
          <div className="mt-3 p-2.5 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200 text-xs font-semibold">
            {syncMessage}
          </div>
        )}
        {syncError && (
          <div className="mt-3 p-2.5 rounded-lg bg-rose-50 text-rose-900 border border-rose-200 text-xs font-semibold">
            {syncError}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="ledger-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display font-700 text-base">Top 7 Selling Products — 7d Forecast Demand</h3>
            <span className="text-[11px] font-mono text-[var(--ink-soft)]">Units (next 7d)</span>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={barData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
              <defs>
                <linearGradient id="dashBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#05CD99" />
                  <stop offset="100%" stopColor="#04A67B" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} interval={0} angle={-15} textAnchor="end" height={54} />
              <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                cursor={{ fill: "rgba(67, 24, 255, 0.04)" }}
                labelFormatter={(_label, payload) => payload?.[0]?.payload?.fullName || _label}
                formatter={(value, _name, props) => [
                  `${value} u (Past sales: ${Number(props?.payload?.sales || 0).toLocaleString("en-IN")} u)`,
                  "7d Forecast"
                ]}
              />
              <Bar dataKey="demand" fill="url(#dashBarGrad)" radius={[8, 8, 0, 0]} barSize={34} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="ledger-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display font-700 text-base">Inventory Alerts</h3>
            <span className="text-[11px] font-mono text-[var(--ink-soft)]">{data.alerts.length} active</span>
          </div>
          <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
            {data.alerts.length === 0 && (
              <div className="text-sm text-[var(--ink-soft)] py-4 text-center">No active alerts — inventory levels are healthy.</div>
            )}
            {data.alerts.map((a, i) => (
              <div
                key={i}
                className={`flex items-center justify-between border border-[var(--line)] border-l-4 rounded-xl p-3 bg-white hover:bg-[#FAFBFD] transition-colors ${
                  a.level === "HIGH" ? "border-l-[var(--brick)]" : "border-l-[var(--turmeric)]"
                }`}
              >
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
      if (res.data.length > 0 && (!selectedProductId || !res.data.some(p => p.id === selectedProductId))) {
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
        <div className="ledger-card p-5 border-t-4 border-t-[var(--bazaar-green)]">
          <div className="flex items-center gap-2 mb-3">
            <ShoppingCart className="w-5 h-5 text-[var(--bazaar-green)]" />
            <h3 className="font-display font-700 text-base">Record Product Sale</h3>
          </div>
          <p className="text-xs text-[var(--ink-soft)] mb-4">Record units sold. Automatically updates stock, revenue & profit.</p>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Select Product</label>
              <select value={selectedProductId || ""} onChange={e => setSelectedProductId(e.target.value)}>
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
        <div className="ledger-card p-5 border-t-4 border-t-[var(--turmeric)]">
          <div className="flex items-center gap-2 mb-3">
            <PlusCircle className="w-5 h-5 text-[var(--turmeric)]" />
            <h3 className="font-display font-700 text-base">Replenish Stock</h3>
          </div>
          <p className="text-xs text-[var(--ink-soft)] mb-4">Received supplier shipment? Add stock directly to an existing product.</p>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Select Product</label>
              <select value={selectedProductId || ""} onChange={e => setSelectedProductId(e.target.value)}>
                {products.map(p => (
                  <option key={p.id} value={p.id}>{p.name} (Current Stock: {p.current_stock})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Units to Add (+)</label>
              <input type="number" step="1" value={addStockUnits} onChange={e => setAddStockUnits(e.target.value)} placeholder="e.g. 50" />
            </div>
            <button className="btn-primary w-full" onClick={handleAddStock}>
              Update & Add Stock
            </button>
          </div>
        </div>

        {/* UPDATE LEAD TIME CARD */}
        <div className="ledger-card p-5 border-t-4 border-t-[var(--brand-primary)]">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="w-5 h-5 text-indigo-700" />
            <h3 className="font-display font-700 text-base">Supplier Lead Time</h3>
          </div>
          <p className="text-xs text-[var(--ink-soft)] mb-4">Update supplier lead time (days). Decreases automatically day-by-day.</p>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Select Product</label>
              <select value={selectedProductId || ""} onChange={e => setSelectedProductId(e.target.value)}>
                {products.map(p => (
                  <option key={p.id} value={p.id}>{p.name} (Lead Time: {p.supplier_lead_time_days} days)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Lead Time (Days)</label>
              <input type="number" step="1" value={leadTimeDaysInput} onChange={e => setLeadTimeDaysInput(e.target.value)} placeholder="e.g. 3" />
            </div>
            <button className="btn-primary w-full" onClick={handleUpdateLeadTime}>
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
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="text-left text-xs font-mono uppercase text-[var(--ink-soft)] border-b border-[var(--line)]">
                  <th className="py-2.5 pr-2">Product</th>
                  <th className="pr-2">Category</th>
                  <th className="pr-2">Sell</th>
                  <th className="pr-2">Cost</th>
                  <th className="pr-2">Stock</th>
                  <th className="pr-2">Lead</th>
                  <th className="px-2 text-center whitespace-nowrap">Quick Actions</th>
                  <th className="pl-2 text-right">Delete</th>
                </tr>
              </thead>
              <tbody>
                {products.map(p => (
                  <tr key={p.id} className="border-b border-[var(--line)] last:border-0 hover:bg-[#FAF7EF]/40">
                    <td className="py-3 pr-2 font-semibold">{p.name}</td>
                    <td className="pr-2 text-[var(--ink-soft)]">
                      <span className="text-xs px-2 py-0.5 rounded-md bg-[#FAF7EF] border border-[var(--line)] font-medium whitespace-nowrap">
                        {p.category}
                      </span>
                    </td>
                    <td className="pr-2 font-mono font-bold text-emerald-800 whitespace-nowrap">₹{p.selling_price}</td>
                    <td className="pr-2 font-mono text-[var(--ink-soft)] whitespace-nowrap">₹{p.cost_price}</td>
                    <td className="pr-2 font-mono font-bold">{p.current_stock}</td>
                    <td className="pr-2 font-mono">
                      <span className="inline-flex items-center gap-1 text-xs bg-indigo-50 text-indigo-900 border border-indigo-200 px-2 py-0.5 rounded-full font-bold whitespace-nowrap">
                        <Clock className="w-3 h-3 text-indigo-600" /> {p.supplier_lead_time_days}d
                      </span>
                    </td>
                    <td className="px-2 text-center align-middle">
                      <button
                        type="button"
                        className="magnetic-button inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--bazaar-green)] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-all cursor-pointer hover:bg-[var(--bazaar-green-dark)]"
                        onClick={() => {
                          setSelectedProductId(p.id);
                          setQuickActionProduct(p);
                        }}
                      >
                        <ZapIcon className="h-3.5 w-3.5 text-[var(--turmeric)]" /> Quick Action
                      </button>
                    </td>
                    <td className="pl-2 text-right">
                      <button
                        type="button"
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
  const [showDailySales, setShowDailySales] = useState(false);
  const [showCsvImport, setShowCsvImport] = useState(false);

  const loadReport = useCallback(() => {
    if (!shop) return;
    setLoading(true);
    api.get(`/api/sales-report`, {
      params: { shop_id: shop.id, range, search, category, ...(range === "custom" ? { start_date: startDate, end_date: endDate } : {}) }
    })
      .then(res => setReport(res.data))
      .catch(err => console.error("Unable to load sales report", err))
      .finally(() => setLoading(false));
  }, [shop, range, search, category, startDate, endDate]);

  useEffect(() => { loadReport(); }, [loadReport]);

  const categories = report.categories || [];

  return (
    <div className="fade-in">
      {showDailySales && (
        <DailySalesModal
          shop={shop}
          onClose={() => setShowDailySales(false)}
          onSavedAndRefresh={() => loadReport()}
        />
      )}
      {showCsvImport && (
        <CsvSalesImportModal
          shop={shop}
          onClose={() => setShowCsvImport(false)}
          onImportedAndRefresh={() => loadReport()}
        />
      )}

      <div className="mb-6 flex flex-wrap justify-between items-end gap-3">
        <div>
          <h1 className="font-display text-2xl font-800 mb-1">Sales & Revenue History</h1>
          <p className="text-[var(--ink-soft)] text-sm">Track units sold, revenue, profit, and margin by product for the period you choose.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setShowDailySales(true)} className="btn-primary text-xs py-2.5 px-4 flex items-center gap-1.5">
            <Calendar className="w-4 h-4" /> Update Daily Sales
          </button>
          <button type="button" onClick={() => setShowCsvImport(true)} className="btn-secondary text-xs py-2.5 px-4 flex items-center gap-1.5">
            <Upload className="w-4 h-4" /> Import Sales CSV
          </button>
        </div>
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
        <KpiCard label="Units Sold" value={Number(report.totals.units_sold || 0).toLocaleString("en-IN")} />
        <KpiCard label="Revenue" value={formatExactCurrency(report.totals.revenue)} accent="var(--bazaar-green)" />
        <KpiCard label="Profit" value={formatExactCurrency(report.totals.profit)} accent="#047857" />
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
  const [error, setError] = useState(null);
  const forecastReqId = useRef(0);

  useEffect(() => {
    if (!shop) return;
    api.get(`/api/products`, { params: { shop_id: shop.id } }).then(res => {
      setProducts(res.data);
      if (res.data.length) setProductId(res.data[0].id);
    });
  }, [shop]);

  const categories = [...new Set(products.map(p => p.category))].sort();
  const qLower = productSearch.trim().toLowerCase();
  const filteredProducts = products
    .filter(p => (
      (!categoryFilter || p.category === categoryFilter)
      && (!qLower || p.name.toLowerCase().includes(qLower))
    ))
    .sort((a, b) => {
      if (!qLower) return a.name.localeCompare(b.name);
      const aLower = a.name.toLowerCase();
      const bLower = b.name.toLowerCase();
      const aStarts = aLower.startsWith(qLower) ? 0 : 1;
      const bStarts = bLower.startsWith(qLower) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      const wordRe = new RegExp(`\\b${qLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
      const aWord = wordRe.test(aLower) ? 0 : 1;
      const bWord = wordRe.test(bLower) ? 0 : 1;
      if (aWord !== bWord) return aWord - bWord;
      return a.name.localeCompare(b.name);
    });

  // Automatically keep selected productId synchronized with search/category filter
  useEffect(() => {
    if (filteredProducts.length === 0) {
      if (productId !== null) setProductId(null);
      setResult(null);
      return;
    }
    if (!filteredProducts.some(p => p.id === productId)) {
      setProductId(filteredProducts[0].id);
    }
  }, [filteredProducts, productId]);

  const runForecast = useCallback(() => {
    if (!productId) return;
    const reqId = ++forecastReqId.current;
    setLoading(true);
    setError(null);
    api.post(`/api/forecast/generate`, { product_id: productId, horizon_days: horizon })
      .then(res => {
        if (forecastReqId.current === reqId) {
          setResult(res.data);
        }
      })
      .catch(err => {
        if (forecastReqId.current === reqId) {
          setError(err.response?.data?.detail || "Could not load forecast for this product.");
        }
      })
      .finally(() => {
        if (forecastReqId.current === reqId) {
          setLoading(false);
        }
      });
  }, [productId, horizon]);

  useEffect(() => { runForecast(); }, [runForecast]);

  const product = filteredProducts.find(p => p.id === productId) || products.find(p => p.id === productId);
  // Prevent showing stale numbers from a previously selected product while switching
  const activeResult = result && result.product?.id === productId ? result : null;
  const modelMape = activeResult ? Number(activeResult.forecast.model_metrics.mape || 0) : 0;
  const errorRate = modelMape / 100;
  const chartData = activeResult ? [
    ...activeResult.forecast.historical.map((h, index, history) => ({
      date: h.date,
      actual: h.actual_units,
      forecast: index === history.length - 1 ? h.actual_units : null,
    })),
    ...activeResult.forecast.daily_forecast.map(f => ({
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
  const forecastStartDate = activeResult?.forecast.daily_forecast[0]?.date;
  const stockCoverDays = activeResult && product && activeResult.forecast.avg_daily_demand > 0
    ? Math.floor(product.current_stock / activeResult.forecast.avg_daily_demand)
    : 0;
  const nextSevenDays = activeResult ? activeResult.forecast.daily_forecast.slice(0, 7) : [];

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
          <select className="w-64" value={productId || ""} onChange={e => setProductId(e.target.value)}>
            {filteredProducts.length === 0 && <option value="">No matching products</option>}
            {filteredProducts.map(p => <option key={p.id} value={p.id}>{p.name} — {p.category}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Forecast Horizon</label>
          <select className="w-48" value={horizon} onChange={e => setHorizon(parseInt(e.target.value, 10))}>
            <option value={1}>1 Day (Next Day)</option>
            <option value={7}>7 Days</option>
            <option value={14}>14 Days</option>
            <option value={30}>30 Days</option>
            <option value={90}>3 Months</option>
          </select>
        </div>
        <div className="self-end">
          <button className="btn-secondary flex items-center gap-2" onClick={runForecast} disabled={loading || !productId}>
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Calculating…" : "Refresh Forecast"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-xl bg-rose-50 text-rose-900 border border-rose-200 text-xs font-semibold">
          {error}
        </div>
      )}

      {!loading && filteredProducts.length === 0 && (
        <div className="ledger-card p-8 text-center text-[var(--ink-soft)]">
          No matching products found. Try clearing the search box or changing the category.
        </div>
      )}

      {loading && !activeResult && product && (
        <div className="ledger-card p-8 text-center text-[var(--ink-soft)] font-mono text-sm">
          Loading forecast for <strong className="text-[var(--ink)]">{product.name}</strong>…
        </div>
      )}

      {activeResult && product && (
        <>
          {activeResult.forecast.data_sufficiency?.warning && (
            <div className="mb-4 p-3 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--turmeric)]" />
              <span>{activeResult.forecast.data_sufficiency.warning}</span>
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
            <KpiCard label="Expected Demand" value={`${activeResult.forecast.expected_demand} units`} accent="var(--bazaar-green)" />
            <KpiCard label="Current Stock" value={`${product.current_stock} units`} />
            <KpiCard label="Daily Average" value={`${activeResult.forecast.avg_daily_demand} units`} />
            <KpiCard label="Stock Cover" value={`${stockCoverDays} days`} accent={stockCoverDays < product.supplier_lead_time_days ? "var(--risk-high)" : "var(--ink)"} />
            <div className="ledger-card tag-corner p-5">
              <div className="text-xs font-mono uppercase tracking-wide text-[var(--ink-soft)] mb-2">Stockout Risk</div>
              <RiskStamp level={activeResult.analysis.stockout_risk} />
            </div>
          </div>

          <div className="ledger-card p-5 mb-6">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display font-700 text-base">{product.name} — Sales History &amp; Future Demand</h3>
              <div className="hidden">
                Model MAE: <span className="font-bold text-[var(--ink)]">{activeResult.forecast.model_metrics.mae} units</span> · MAPE: <span className="font-bold text-[var(--ink)]">{activeResult.forecast.model_metrics.mape}%</span>
              </div>
              <span title={`Technical detail: MAE ${activeResult.forecast.model_metrics.mae} units; MAPE ${activeResult.forecast.model_metrics.mape}%`} className="text-xs font-mono text-[var(--ink-soft)] cursor-help border-b border-dotted border-[var(--ink-soft)]">Typically accurate within ~{Math.round(modelMape)}%</span>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 mb-4 text-xs text-[var(--ink-soft)]">
              <span><span className="inline-block w-5 border-t-2 border-[#625F55] align-middle mr-1" /> Past sales</span>
              <span><span className="inline-block w-5 border-t-[3px] border-[var(--bazaar-green)] align-middle mr-1" /> Expected daily demand</span>
              <span><span className="inline-block w-5 h-2 bg-[#E9C46A]/35 border border-[#E9C46A] align-middle mr-1" /> Likely demand range</span>
              <span className="font-medium">The dashed line marks where the forecast starts.</span>
            </div>
            <ResponsiveContainer width="100%" height={320}>
              <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#64748B" }} axisLine={false} tickLine={false} interval={Math.max(0, Math.ceil(chartData.length / 6) - 1)} tickFormatter={date => date.slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} label={{ value: "Units per day", angle: -90, position: "insideLeft", style: { fontSize: 11, fill: "#6B675D" } }} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} labelFormatter={date => `${product.name} · ${date}`} formatter={(value, name) => name === "Likely range" ? [`${value[0]}–${value[1]} units`, name] : [`${value} units`, name]} />
                <ReferenceLine x={forecastStartDate} stroke="var(--ink)" strokeDasharray="4 4" label={{ value: "Forecast starts", position: "insideTopRight", fontSize: 11, fill: "#4A463D" }} />
                <Area type="monotone" dataKey="confidenceBand" name="Likely range" stroke="none" fill="#E9C46A" fillOpacity={0.3} legendType="none" connectNulls />
                <Line type="monotone" dataKey="actual" name="Past sales" stroke="#625F55" strokeWidth={2.5} dot={false} connectNulls />
                <Line type="monotone" dataKey="forecast" name="Expected demand" stroke="var(--bazaar-green)" strokeWidth={2.5} dot={false} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
            <ChartInsight text={activeResult.ai_insight} productName={product.name} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="ledger-card p-5">
              <h3 className="font-display font-700 mb-2 text-base">Smart Reorder Recommendation — {product.name}</h3>
              <div className="font-display text-3xl font-800 text-[var(--bazaar-green)] mb-2">
                Order {activeResult.analysis.reorder.recommended_reorder_qty} units
              </div>
              <p className="text-sm text-[var(--ink-soft)] leading-relaxed">{activeResult.analysis.reorder.reason}</p>
            </div>
            <div className="ledger-card p-5">
              <h3 className="font-display font-700 mb-3 text-base">Estimated Business Impact</h3>
              <div className="flex justify-between items-center text-sm py-2 border-b border-[var(--line)]">
                <span className="text-[var(--ink-soft)]">Est. Potential Lost Sales</span>
                <span className="font-semibold font-mono text-[var(--brick)]">₹{activeResult.analysis.lost_sales.potential_lost_revenue}</span>
              </div>
              <div className="flex justify-between items-center text-sm py-2">
                <span className="text-[var(--ink-soft)]">Est. Excess Inventory Cost</span>
                <span className="font-semibold font-mono text-[var(--turmeric)]">₹{activeResult.analysis.excess_cost.potential_excess_cost}</span>
              </div>
            </div>
          </div>

          <div className="ledger-card p-5 mt-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display font-700 text-base">How Much You May Sell Each Day — {product.name}</h3>
                <p className="text-xs text-[var(--ink-soft)] mt-1">Daily forecast for <strong className="text-[var(--ink)]">{product.name}</strong> (likely range is based on past forecast accuracy).</p>
              </div>
              <span className="text-xs font-mono text-[var(--ink-soft)]">{horizon === 1 ? "Tomorrow" : `Next ${nextSevenDays.length} days`}</span>
            </div>
            <div className="overflow-x-auto pb-2"><div className="flex gap-3 min-w-max">
              {nextSevenDays.map((day) => {
                const low = Math.max(0, Math.round(day.predicted_units * (1 - errorRate)));
                const high = Math.round(day.predicted_units * (1 + errorRate));
                const date = new Date(`${day.date}T00:00:00`);
                const now = new Date();
                const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
                const tmrw = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
                const tmrwLocal = `${tmrw.getFullYear()}-${String(tmrw.getMonth() + 1).padStart(2, "0")}-${String(tmrw.getDate()).padStart(2, "0")}`;
                const dayLabel = day.date === tmrwLocal
                  ? "Tomorrow"
                  : day.date === todayLocal
                    ? "Today"
                    : date.toLocaleDateString(undefined, { weekday: "short" });
                const dateLabel = date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
                return (
                  <div key={day.date} className="w-36 shrink-0 rounded-xl border border-[var(--line)] bg-[#FAF7EF] p-3">
                    <div className="text-xs font-semibold">{dayLabel}</div>
                    <div className="text-[10px] font-mono text-[var(--ink-soft)]">{dateLabel}</div>
                    {(day.is_weekend === 1 || day.festival_name) && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {day.is_weekend === 1 && <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">Weekend</span>}
                        {day.festival_name && <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">{day.festival_name}</span>}
                      </div>
                    )}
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
  const [orders, setOrders] = useState([]);
  const [activeFilter, setActiveFilter] = useState(riskFilter || "all");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [addingStockRow, setAddingStockRow] = useState(null);
  const [addStockQty, setAddStockQty] = useState("");
  const [loading, setLoading] = useState(true);
  const [orderNotice, setOrderNotice] = useState("");
  const [orderError, setOrderError] = useState("");

  useEffect(() => {
    setActiveFilter(riskFilter || "all");
  }, [riskFilter]);

  const loadRisks = useCallback((showSpinner = false) => {
    if (!shop) return;
    if (showSpinner) setLoading(true);
    Promise.all([
      api.get(`/api/inventory/risks`, { params: { shop_id: shop.id } }),
      api.get(`/api/purchase-orders`),
    ])
      .then(([riskRes, poRes]) => {
        setRows(riskRes.data);
        setOrders(poRes.data || []);
      })
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, [shop]);

  useEffect(() => { loadRisks(true); }, [loadRisks]);

  const handleQuickAddStock = async (row) => {
    const qty = parseFloat(addStockQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setOrderError("Enter a positive stock quantity to add.");
      return;
    }
    setOrderNotice("");
    setOrderError("");
    try {
      const res = await api.post(`/api/products/stock`, {
        product_id: row.product_id,
        add_stock: qty,
      });
      setOrderNotice(`Added +${qty} units to ${row.product_name} (Current stock: ${res.data.current_stock}). Advisory recalculated.`);
      setAddingStockRow(null);
      setAddStockQty("");
      loadRisks(false);
    } catch (err) {
      setOrderError(err.response?.data?.detail || "Could not add stock.");
    }
  };

  const placeOrder = async (row) => {
    setOrderNotice("");
    setOrderError("");
    try {
      await api.post(`/api/purchase-orders`, {
        product_id: row.product_id,
        order_quantity: row.reorder.recommended_reorder_qty,
      });
      setOrderNotice(`Purchase order placed for ${row.reorder.recommended_reorder_qty} units of ${row.product_name}.`);
      loadRisks();
    } catch (err) {
      setOrderError(err.response?.data?.detail || "Could not place purchase order.");
    }
  };

  const markReceived = async (po) => {
    setOrderNotice("");
    setOrderError("");
    try {
      await api.post(`/api/purchase-orders/${po._id}/receive`);
      setOrderNotice(`Received ${po.order_quantity} units of ${po.product_name} into current stock.`);
      loadRisks();
    } catch (err) {
      setOrderError(err.response?.data?.detail || "Could not mark purchase order received.");
    }
  };

  if (loading && rows.length === 0) return <div className="p-8 text-[var(--ink-soft)] font-mono">Analyzing inventory risks…</div>;

  const nowObj = new Date();
  const todayStr = `${nowObj.getFullYear()}-${String(nowObj.getMonth() + 1).padStart(2, "0")}-${String(nowObj.getDate()).padStart(2, "0")}`;
  const daysUntil = (iso) => {
    if (!iso) return null;
    return Math.round((new Date(`${iso}T00:00:00Z`) - new Date(`${todayStr}T00:00:00Z`)) / 86400000);
  };

  const reorderCount = rows.filter(r => r.reorder.recommended_reorder_qty > 0).length;
  const stockoutCount = rows.filter(r => ["HIGH", "MEDIUM"].includes(r.stockout_risk)).length;
  const overstockCount = rows.filter(r => ["HIGH", "MEDIUM"].includes(r.overstock_risk)).length;
  const expiringCount = rows.filter(r => {
    const d = daysUntil(r.expiry_date);
    return d !== null && d <= 7;
  }).length;
  const totalLostSales = rows.reduce((s, r) => s + Number(r.lost_sales?.potential_lost_revenue || 0), 0);
  const totalExcessCost = rows.reduce((s, r) => s + Number(r.excess_cost?.potential_excess_cost || 0), 0);

  const categories = [...new Set(rows.map(r => r.category).filter(Boolean))].sort();

  const filteredRows = rows
    .filter(r => {
      if (activeFilter === "stockout" && !["HIGH", "MEDIUM"].includes(r.stockout_risk)) return false;
      if (activeFilter === "overstock" && !["HIGH", "MEDIUM"].includes(r.overstock_risk)) return false;
      if (activeFilter === "reorder" && r.reorder.recommended_reorder_qty <= 0) return false;
      if (activeFilter === "expiring") {
        const d = daysUntil(r.expiry_date);
        if (d === null || d > 7) return false;
      }
      if (categoryFilter && r.category !== categoryFilter) return false;
      if (search && !r.product_name.toLowerCase().includes(search.trim().toLowerCase())) return false;
      return true;
    })
    .sort((a, b) => {
      if (activeFilter === "overstock") {
        return Number(b.excess_cost?.potential_excess_cost || 0) - Number(a.excess_cost?.potential_excess_cost || 0);
      }
      const riskRank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
      const diffRank = (riskRank[a.stockout_risk] ?? 2) - (riskRank[b.stockout_risk] ?? 2);
      if (diffRank !== 0) return diffRank;
      return (b.reorder?.recommended_reorder_qty || 0) - (a.reorder?.recommended_reorder_qty || 0);
    });

  const filterLabel = activeFilter === "stockout"
    ? "Stockout-risk products"
    : activeFilter === "overstock"
      ? "Overstock-risk products"
      : activeFilter === "reorder"
        ? "Products to reorder"
        : activeFilter === "expiring"
          ? "Expiring within 7 days"
          : "All products";

  const chartTitle = activeFilter === "overstock"
    ? "Top 8 Overstocked Products — Available Stock vs 7d Demand"
    : "Top 8 Priority Products — Available Stock vs 7d Demand";

  const histData = filteredRows.slice(0, 8).map(r => ({
    name: r.product_name.length > 14 ? `${r.product_name.slice(0, 12)}…` : r.product_name,
    fullName: r.product_name,
    stock: r.available_stock ?? r.current_stock,
    demand: r.expected_demand,
    reorderPoint: r.reorder_point,
  }));

  return (
    <div className="fade-in">
      <div className="mb-6 flex flex-wrap justify-between items-end gap-3">
        <div>
          <h1 className="font-display text-2xl font-800 mb-1">Smart Inventory Advisor</h1>
          <p className="text-[var(--ink-soft)] text-sm">
            Lead-time reorder targets, available stock (on-hand − reserved + incoming arriving in time), expiry guardrails, and purchase orders.
          </p>
        </div>
        <button type="button" onClick={() => loadRisks(false)} className="btn-secondary text-xs py-2 px-3.5 flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Advisory
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard label="Need Reorder" value={reorderCount} accent="var(--bazaar-green)" onClick={() => setActiveFilter("reorder")} />
        <KpiCard label="Stockout Risks" value={stockoutCount} accent="var(--risk-high)" onClick={() => setActiveFilter("stockout")} />
        <KpiCard label="Est. Lost Sales Risk" value={formatCompactCurrency(totalLostSales)} title={formatExactCurrency(totalLostSales)} accent="var(--brick)" />
        <KpiCard label="Excess Capital Tied Up" value={formatCompactCurrency(totalExcessCost)} title={formatExactCurrency(totalExcessCost)} accent="var(--turmeric)" onClick={() => setActiveFilter("overstock")} />
      </div>

      {/* Filter & Search Bar */}
      <div className="ledger-card p-4 mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            ["all", `All (${rows.length})`],
            ["reorder", `Reorder (${reorderCount})`],
            ["stockout", `Stockout Risk (${stockoutCount})`],
            ["overstock", `Overstock (${overstockCount})`],
            ["expiring", `Expiring ≤7d (${expiringCount})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveFilter(key)}
              className={`${activeFilter === key ? "btn-primary" : "btn-secondary"} text-xs py-2 px-3`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search product..."
            className="sm:w-48"
          />
          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            className="sm:w-44"
          >
            <option value="">All categories</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>

      {orderNotice && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-200 text-xs font-semibold">
          {orderNotice}
        </div>
      )}
      {orderError && (
        <div className="mb-4 p-3 rounded-xl bg-rose-50 text-rose-900 border border-rose-200 text-xs font-semibold">
          {orderError}
        </div>
      )}

      <div className="ledger-card p-5 mb-6">
        <h3 className="font-display font-700 mb-4 text-base">{chartTitle}</h3>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={histData}>
            <defs>
              <linearGradient id="invStockGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FFCE20" />
                <stop offset="100%" stopColor="#F59E0B" />
              </linearGradient>
              <linearGradient id="invDemandGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#05CD99" />
                <stop offset="100%" stopColor="#04A67B" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} interval={0} angle={-15} textAnchor="end" height={54} />
            <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={CHART_TOOLTIP_STYLE} cursor={{ fill: "rgba(67, 24, 255, 0.04)" }} labelFormatter={(_l, p) => p?.[0]?.payload?.fullName || _l} />
            <Legend />
            <Bar dataKey="stock" name="Available Stock" fill="url(#invStockGrad)" radius={[6, 6, 0, 0]} />
            <Bar dataKey="demand" name="Forecast Demand (7d)" fill="url(#invDemandGrad)" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="ledger-card p-5 overflow-x-auto mb-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-700 text-base">
            Risk &amp; Reorder Breakdown — {filterLabel} ({filteredRows.length})
          </h3>
          <span className="text-xs font-mono text-[var(--ink-soft)]">Click &ldquo;Why?&rdquo; on any row to see lead-time calculation</span>
        </div>
        <table className="w-full min-w-[920px] text-sm">
          <thead>
            <tr className="text-left text-xs font-mono uppercase text-[var(--ink-soft)] border-b border-[var(--line)]">
              <th className="py-2.5 pr-3">Product</th>
              <th className="pr-3">Available Stock</th>
              <th className="pr-3">Lead-Time Target</th>
              <th className="pr-3">7d Demand &amp; Cover</th>
              <th className="pr-3">Stockout</th>
              <th className="pr-3">Overstock</th>
              <th className="pr-3">Impact (₹)</th>
              <th className="pr-3">Reorder Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map(r => {
              const expDays = daysUntil(r.expiry_date);
              const isExpanded = expandedId === r.product_id;
              return (
                <React.Fragment key={r.product_id}>
                  <tr className="border-b border-[var(--line)] last:border-0 hover:bg-[#FAF7EF]/40">
                    <td className="py-3 pr-3">
                      <div className="font-semibold">{r.product_name}</div>
                      <div className="text-[11px] text-[var(--ink-soft)] flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span>{r.category}</span>
                        {r.expiry_date && (
                          <span className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                            expDays !== null && expDays <= 7
                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                              : "bg-slate-100 text-slate-600"
                          }`}>
                            Exp: {r.expiry_date}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="pr-3">
                      <div className="font-mono font-bold">{r.available_stock ?? r.current_stock} u</div>
                      <div className="text-[10px] font-mono text-[var(--ink-soft)]">
                        On hand {r.current_stock}
                        {r.reserved_stock > 0 ? ` · Res -${r.reserved_stock}` : ""}
                        {r.incoming_stock > 0 ? ` · Inc +${r.incoming_stock}` : ""}
                      </div>
                    </td>
                    <td className="pr-3">
                      <div className="font-mono font-semibold">{r.reorder_point ?? "—"} u ({r.supplier_lead_time}d)</div>
                      <div className="text-[10px] font-mono text-[var(--ink-soft)]">
                        LT {r.lead_time_demand} + Safety {r.safety_stock}
                      </div>
                    </td>
                    <td className="pr-3">
                      <div className="font-mono font-semibold">{r.expected_demand} u</div>
                      <div className="text-[10px] font-mono text-[var(--ink-soft)]">
                        {r.days_of_cover !== null && r.days_of_cover !== undefined ? `${r.days_of_cover}d cover` : "—"}
                        {r.minimum_order_quantity > 1 ? ` · MOQ ${r.minimum_order_quantity}` : ""}
                      </div>
                    </td>
                    <td className="pr-3"><RiskStamp level={r.stockout_risk} /></td>
                    <td className="pr-3"><RiskStamp level={r.overstock_risk} /></td>
                    <td className="pr-3 font-mono text-xs">
                      {r.lost_sales.potential_lost_revenue > 0 && (
                        <div className="text-[var(--brick)]">Lost: ₹{r.lost_sales.potential_lost_revenue}</div>
                      )}
                      {r.excess_cost.potential_excess_cost > 0 && (
                        <div className="text-amber-700">Excess: ₹{r.excess_cost.potential_excess_cost}</div>
                      )}
                      {r.lost_sales.potential_lost_revenue === 0 && r.excess_cost.potential_excess_cost === 0 && (
                        <span className="text-[var(--ink-soft)]">Balanced</span>
                      )}
                    </td>
                    <td className="pr-3 font-bold font-mono text-[var(--bazaar-green)]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{r.reorder.recommended_reorder_qty} units</span>
                        {r.reorder.recommended_reorder_qty > 0 && (
                          <button
                            type="button"
                            onClick={() => placeOrder(r)}
                            className="text-[11px] font-sans font-semibold px-2 py-0.5 rounded bg-[var(--bazaar-green)] text-white hover:bg-[var(--bazaar-green-dark)] cursor-pointer"
                          >
                            Order
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (addingStockRow === r.product_id) {
                              setAddingStockRow(null);
                              setAddStockQty("");
                            } else {
                              setAddingStockRow(r.product_id);
                              setAddStockQty(String(r.reorder.recommended_reorder_qty || 20));
                            }
                          }}
                          className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                        >
                          + Stock
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : r.product_id)}
                          className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border border-[var(--line)] text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
                        >
                          {isExpanded ? "Hide" : "Why?"}
                        </button>
                      </div>
                      {addingStockRow === r.product_id && (
                        <div className="mt-2 flex items-center gap-1.5">
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={addStockQty}
                            onChange={e => setAddStockQty(e.target.value)}
                            className="w-20 py-1 px-2 text-xs font-mono"
                            placeholder="+Qty"
                          />
                          <button
                            type="button"
                            onClick={() => handleQuickAddStock(r)}
                            className="px-2 py-1 rounded bg-[var(--brand-primary)] text-white text-[11px] font-sans font-semibold cursor-pointer"
                          >
                            Add
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="bg-[#F4F7FE]/70 border-b border-[var(--line)]">
                      <td colSpan="8" className="px-4 py-2.5 text-xs text-[var(--ink)]">
                        <strong>Recommendation Reason:</strong> {r.reorder.reason}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {filteredRows.length === 0 && (
              <tr>
                <td colSpan="8" className="py-6 text-center text-[var(--ink-soft)]">No products match this filter.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Purchase Orders History */}
      <div className="ledger-card p-5 overflow-x-auto">
        <h3 className="font-display font-700 mb-3 text-base">Purchase Orders ({orders.length})</h3>
        {orders.length === 0 ? (
          <div className="text-xs text-[var(--ink-soft)] py-3">
            No purchase orders placed yet. Click <strong>Order</strong> next to any product above to schedule replenishment.
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left font-mono uppercase text-[var(--ink-soft)] border-b border-[var(--line)]">
                <th className="py-2 pr-3">Product</th>
                <th className="pr-3">Ordered Qty</th>
                <th className="pr-3">Order Date</th>
                <th className="pr-3">Expected Delivery</th>
                <th className="pr-3">Status</th>
                <th className="pr-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {orders.slice(0, 15).map(po => (
                <tr key={po._id} className="border-b border-[var(--line)] last:border-0">
                  <td className="py-2.5 pr-3 font-semibold">{po.product_name}</td>
                  <td className="pr-3 font-mono font-bold">{po.order_quantity} units</td>
                  <td className="pr-3 font-mono">{po.order_date}</td>
                  <td className="pr-3 font-mono">{po.expected_delivery_date}</td>
                  <td className="pr-3">
                    <span className={`stamp ${po.status === "received" ? "stamp-low" : "stamp-medium"}`}>
                      {po.status.toUpperCase()}
                    </span>
                  </td>
                  <td className="pr-3 text-right">
                    {po.status === "ordered" && (
                      <button
                        type="button"
                        onClick={() => markReceived(po)}
                        className="px-2.5 py-1 rounded bg-[var(--brand-primary)] text-white font-semibold cursor-pointer"
                      >
                        Mark Received
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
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
    { label: "10% Price Cut", price: -10, promo: false, event: false },
    { label: "Festival Sale (15% Off)", price: 0, promo: true, discount: 15, event: true },
    { label: "5% Price Increase", price: 5, promo: false, event: false },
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

  const pctChange = result?.scenario_forecast?.percentage_change ?? 0;
  const summaryHeadline = pctChange > 0
    ? `Customers may buy about ${pctChange}% more over the next 7 days.`
    : pctChange < 0
      ? `Customers may buy about ${Math.abs(pctChange)}% less over the next 7 days.`
      : "Expected sales stay about the same as your normal week.";

  return (
    <div className="fade-in">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-800 mb-1">Test Price &amp; Offer Ideas</h1>
        <p className="text-[var(--ink-soft)] text-sm">See how changing prices, running a discount, or festival rush may affect your 7-day sales and stock.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="ledger-card p-5 h-fit space-y-4">
          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Pick a Product</label>
            <select value={productId || ""} onChange={e => setProductId(e.target.value)}>
              {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-2">Try a Quick Idea</label>
            <div className="flex flex-wrap gap-2">
              {presets.map(preset => <button key={preset.label} type="button" className="text-xs px-3 py-1.5 rounded-full border border-[var(--line)] hover:border-[var(--bazaar-green)] hover:text-[var(--bazaar-green)] transition-colors cursor-pointer" onClick={() => applyPreset(preset)}>{preset.label}</button>)}
            </div>
          </div>
          <div>
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Change Price by (%)</label>
            <input type="number" value={priceChange} onChange={e => setPriceChange(parseFloat(e.target.value) || 0)} placeholder="e.g. -10" />
            <p className="text-[11px] text-[var(--ink-soft)] mt-1">Use -10 for a 10% price cut, or 5 for a 5% price increase.</p>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <input type="checkbox" id="promo-cb" className="w-4 h-4" checked={promo} onChange={e => setPromo(e.target.checked)} style={{ width: "auto" }} />
            <label htmlFor="promo-cb" className="text-sm font-semibold cursor-pointer">Run a Special Offer / Discount</label>
          </div>
          {promo && (
            <div>
              <label className="text-xs font-mono uppercase text-[var(--ink-soft)] block mb-1">Offer Discount (%)</label>
              <input type="number" value={discount} onChange={e => setDiscount(parseFloat(e.target.value) || 0)} />
            </div>
          )}
          <div className="flex items-center gap-2 pt-1">
            <input type="checkbox" id="event-cb" className="w-4 h-4" checked={event} onChange={e => setEvent(e.target.checked)} style={{ width: "auto" }} />
            <label htmlFor="event-cb" className="text-sm font-semibold cursor-pointer">Festival / Holiday Rush (e.g. Diwali)</label>
          </div>
          <button className="btn-primary w-full mt-2" onClick={simulate} disabled={loading}>
            {loading ? "Checking Impact…" : "Check Expected Impact"}
          </button>
          {selectedProduct && <p className="text-xs text-[var(--ink-soft)] rounded-lg bg-[#F4F8F5] p-3 border border-[#DCEBE1]">Checking next 7 days for <span className="font-semibold text-[var(--ink)]">{selectedProduct.name}</span>.</p>}
        </div>

        <div className="lg:col-span-2">
          {result ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="md:col-span-2 ledger-card p-4 bg-[#F4F8F5] border-[#D8EBDD] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-mono uppercase text-[var(--ink-soft)]">Summary</div>
                  <div className="font-semibold mt-1">{summaryHeadline}</div>
                </div>
                <span className={`font-display text-2xl font-800 ${pctChange > 0 ? "text-[var(--bazaar-green)]" : pctChange < 0 ? "text-[var(--brick)]" : "text-[var(--ink-soft)]"}`}>
                  {pctChange > 0 ? `+${pctChange}%` : `${pctChange}%`}
                </span>
              </div>
              <div className="ledger-card p-5">
                <div className="text-xs font-mono uppercase text-[var(--ink-soft)] mb-2">Without Any Changes (Next 7 Days)</div>
                <div className="font-display text-3xl font-800 mb-2">{result.current_forecast.expected_demand} units</div>
                <div className="mb-3 flex items-center gap-2 text-xs text-[var(--ink-soft)]">
                  <span>Stockout risk:</span>
                  <RiskStamp level={result.current_forecast.stockout_risk} />
                </div>
                <div className="text-sm text-[var(--ink-soft)]">
                  Suggested order: <span className="font-semibold text-[var(--ink)]">{result.current_forecast.recommended_reorder_qty} units</span>
                </div>
              </div>

              <div className="ledger-card p-5 border-2 border-[var(--bazaar-green)]">
                <div className="text-xs font-mono uppercase text-[var(--ink-soft)] mb-2">With Your Changes (Next 7 Days)</div>
                <div className="font-display text-3xl font-800 mb-2 text-[var(--bazaar-green)]">
                  {result.scenario_forecast.expected_demand} units
                  <span className="text-sm ml-2 font-mono" style={{ color: pctChange > 0 ? "var(--bazaar-green)" : pctChange < 0 ? "var(--brick)" : "var(--ink-soft)" }}>
                    ({pctChange > 0 ? `+${pctChange}%` : `${pctChange}%`})
                  </span>
                </div>
                <div className="mb-3 flex items-center gap-2 text-xs text-[var(--ink-soft)]">
                  <span>Stockout risk:</span>
                  <RiskStamp level={result.scenario_forecast.stockout_risk} />
                </div>
                <div className="text-sm text-[var(--ink-soft)]">
                  Suggested order: <span className="font-semibold text-[var(--ink)]">{result.scenario_forecast.recommended_reorder_qty} units</span>
                </div>
              </div>

              <div className="md:col-span-2 text-xs text-[var(--ink-soft)] bg-[#FAF7EF] p-3 rounded-lg border border-[var(--line)]">
                * {result.label}
              </div>
            </div>
          ) : (
            <div className="ledger-card p-12 text-center text-[var(--ink-soft)] h-full flex flex-col items-center justify-center">
              <Zap className="w-10 h-10 text-[var(--turmeric)] mb-3 opacity-80" />
              <div className="font-display font-700 text-lg text-[var(--ink)] mb-1">Ready to Test an Idea</div>
              <p className="text-sm max-w-sm">Pick a product on the left, adjust price or offers, and click Check Expected Impact.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------- RICH MARKDOWN & HIGHLIGHT RENDERER ----------------
function FormattedMessage({ content }) {
  if (!content) return null;

  const lines = content.split('\n');

  const renderTextWithHighlights = (text) => {
    const parts = text.split(/(\*\*.*?\*\*|\*.*?\*)/g);

    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
        const inner = part.slice(2, -2);

        if (inner.includes('HIGH stockout') || inner === 'HIGH') {
          return (
            <span key={idx} className="inline-flex items-center gap-1 font-bold px-2 py-0.5 mx-0.5 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-md">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
              {inner}
            </span>
          );
        }
        if (inner.includes('MEDIUM stockout') || inner === 'MEDIUM') {
          return (
            <span key={idx} className="inline-flex items-center gap-1 font-bold px-2 py-0.5 mx-0.5 text-xs bg-amber-50 text-amber-800 border border-amber-200 rounded-md">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              {inner}
            </span>
          );
        }
        if (inner.includes('LOW stockout') || inner === 'LOW') {
          return (
            <span key={idx} className="inline-flex items-center gap-1 font-bold px-2 py-0.5 mx-0.5 text-xs bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {inner}
            </span>
          );
        }

        return (
          <strong key={idx} className="font-semibold text-[var(--ink)]">
            {inner}
          </strong>
        );
      }

      if (part.startsWith('*') && part.endsWith('*') && part.length >= 3 && !part.startsWith('**')) {
        const inner = part.slice(1, -1);
        return (
          <em key={idx} className="font-medium text-emerald-700 not-italic">
            {inner}
          </em>
        );
      }

      return part;
    });
  };

  // Group consecutive markdown table rows into proper <table> blocks
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      blocks.push({ type: 'table', lines: tableLines });
    } else {
      blocks.push({ type: 'line', text: lines[i] });
      i++;
    }
  }

  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {blocks.map((block, bIdx) => {
        if (block.type === 'table') {
          const parsedRows = block.lines
            .filter(l => !/^\|[\s\-:|]+\|$/.test(l))
            .map(l => l.slice(1, -1).split('|').map(c => c.trim()));
          if (parsedRows.length === 0) return null;
          const [header, ...body] = parsedRows;
          return (
            <div key={bIdx} className="overflow-x-auto my-2 rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left font-mono uppercase text-[10px] text-[var(--ink-soft)]">
                    {header.map((h, hIdx) => (
                      <th key={hIdx} className="py-2 px-3 whitespace-nowrap">{renderTextWithHighlights(h)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {body.map((r, rIdx) => (
                    <tr key={rIdx} className="border-b border-slate-100 last:border-0">
                      {r.map((cell, cIdx) => (
                        <td key={cIdx} className="py-2 px-3 text-slate-700 whitespace-nowrap">{renderTextWithHighlights(cell)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        const trimmed = block.text.trim();
        if (!trimmed) return <div key={bIdx} className="h-1" />;
        if (/^-{3,}$/.test(trimmed)) return <hr key={bIdx} className="border-slate-200 my-2" />;

        if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
          const title = trimmed.replace(/^#{2,3}\s+/, '').replace(/\*\*/g, '');
          return (
            <div key={bIdx} className="font-bold text-sm text-slate-900 mt-2 mb-1 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{title}</span>
            </div>
          );
        }

        if (trimmed.startsWith('**') && trimmed.endsWith('**') && !trimmed.slice(2, -2).includes('**')) {
          const title = trimmed.slice(2, -2);
          return (
            <div key={bIdx} className="font-bold text-base text-slate-900 mb-1.5 flex items-center gap-2 pb-1 border-b border-slate-200/60">
              <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{title}</span>
            </div>
          );
        }

        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          const isNested = /^\s{2,}/.test(block.text);
          const bulletContent = trimmed.substring(2);
          return (
            <div key={bIdx} className={`flex items-start gap-2.5 my-1 ${isNested ? "pl-6" : "pl-1"}`}>
              <div className={`w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${isNested ? "bg-slate-400" : "bg-emerald-500"}`} />
              <div className="flex-1 text-slate-700">
                {renderTextWithHighlights(bulletContent)}
              </div>
            </div>
          );
        }

        const numMatch = trimmed.match(/^(\d+)\.\s+(.*)/);
        if (numMatch) {
          return (
            <div key={bIdx} className="flex items-start gap-2.5 my-1 pl-1">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold shrink-0 mt-0.5">
                {numMatch[1]}
              </span>
              <div className="flex-1 text-slate-700">
                {renderTextWithHighlights(numMatch[2])}
              </div>
            </div>
          );
        }

        return (
          <p key={bIdx} className="text-slate-700">
            {renderTextWithHighlights(trimmed)}
          </p>
        );
      })}
    </div>
  );
}

// ---------------- AI ASSISTANT ----------------
const WELCOME_MESSAGE = {
  role: "assistant",
  text: "**Welcome to ForecastIQ AI Assistant!**\n\nAsk me anything about your store — current stock, daily sales, expected demand, what to reorder, or price and offer ideas."
};

function Assistant({ shop }) {
  const [sessionId, setSessionId] = useState(() => {
    if (!shop?.id) return "default";
    const key = `forecastiq_ai_session_${shop.id}`;
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const created = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, created);
    return created;
  });
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const chatEndRef = useRef(null);

  const suggestions = [
    { label: "Give me today's store summary.", icon: "📊" },
    { label: "Which products should I reorder, and how much stock do I currently have?", icon: "📦" },
    { label: "Show me the inventory of milk.", icon: "🥛" },
    { label: "What happens if supplier delivery takes 5 days for Milk 1L?", icon: "⚡" },
    { label: "Compare milk and curd sales this month.", icon: "📈" },
  ];

  useEffect(() => {
    if (!shop?.id) return;
    const key = `forecastiq_ai_session_${shop.id}`;
    let sid = localStorage.getItem(key);
    if (!sid) {
      sid = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(key, sid);
    }
    setSessionId(sid);

    api.get(`/api/ai/history`, { params: { shop_id: shop.id, session_id: sid } })
      .then(res => {
        const hist = res.data?.messages || [];
        if (hist.length > 0) {
          setMessages([
            WELCOME_MESSAGE,
            ...hist.map(m => ({ role: m.role, text: m.content })),
          ]);
        } else {
          setMessages([WELCOME_MESSAGE]);
        }
      })
      .catch(() => setMessages([WELCOME_MESSAGE]));
  }, [shop]);

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const send = async (text) => {
    const q = text || input;
    if (!q.trim() || !shop) return;
    setMessages(m => [...m, { role: "user", text: q }]);
    setInput("");
    setLoading(true);
    try {
      const res = await api.post(`/api/ai/chat`, {
        shop_id: shop.id,
        session_id: sessionId,
        message: q,
      });
      setMessages(m => [...m, { role: "assistant", text: res.data.answer }]);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setMessages(m => [
        ...m,
        { role: "assistant", text: detail || "Sorry, I couldn't reach the forecasting AI service right now. Please try again." }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const clearChat = async () => {
    if (!shop?.id) return;
    try {
      await api.delete(`/api/ai/history`, { params: { shop_id: shop.id, session_id: sessionId } });
    } catch {
      // ignore if session didn't exist yet
    }
    setMessages([WELCOME_MESSAGE]);
  };

  return (
    <div className="fade-in max-w-4xl mx-auto">
      {/* Header Banner */}
      <div className="ledger-card tag-corner p-5 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[#05CD99] to-[#04A67B] flex items-center justify-center shadow-md shadow-emerald-500/20 text-white shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-800 text-[var(--ink)] tracking-tight">AI Business Assistant</h1>
            <p className="text-[var(--ink-soft)] text-xs sm:text-sm mt-0.5">
              Ask about store inventory, sales trends, demand forecasts, and what-if scenarios.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={clearChat}
          className="btn-secondary text-xs py-2 px-3.5 shrink-0 self-start sm:self-center"
        >
          New Chat
        </button>
      </div>

      {/* Suggestion Chips */}
      <div className="mb-4">
        <div className="text-xs font-semibold text-[var(--ink-soft)] uppercase tracking-wider mb-2 flex items-center gap-1.5">
          <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
          <span>Quick Analysis Prompts</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s, i) => (
            <button
              key={i}
              onClick={() => send(s.label)}
              className="text-xs font-semibold px-3.5 py-2 rounded-xl border border-slate-200 hover:border-emerald-500 bg-white hover:bg-emerald-50/50 text-slate-700 hover:text-emerald-800 shadow-xs hover:shadow-md transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
            >
              <span>{s.icon}</span>
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Chat Container */}
      <div className="ledger-card p-6 mb-4 h-[500px] overflow-y-auto flex flex-col gap-4 bg-white/95 backdrop-blur-sm border border-slate-200/80 shadow-xl shadow-slate-200/40">
        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex items-start gap-3 ${
              m.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            {m.role === "assistant" && (
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
                <Bot className="w-5 h-5" />
              </div>
            )}

            <div
              className={`max-w-[85%] sm:max-w-[80%] p-4 rounded-2xl text-sm ${
                m.role === "user"
                  ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-tr-xs shadow-md shadow-emerald-600/15 font-medium leading-relaxed"
                  : "bg-slate-50 border border-slate-200/80 text-slate-800 rounded-tl-xs shadow-xs"
              }`}
            >
              {m.role === "user" ? (
                <div>{m.text}</div>
              ) : (
                <FormattedMessage content={m.text} />
              )}
            </div>

            {m.role === "user" && (
              <div className="w-9 h-9 rounded-xl bg-slate-800 text-slate-200 flex items-center justify-center shadow-sm shrink-0">
                <User className="w-5 h-5" />
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
              <Bot className="w-5 h-5 animate-pulse" />
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl rounded-tl-xs px-4 py-3 text-slate-600 text-xs flex items-center gap-2.5 shadow-xs">
              <span className="font-semibold text-emerald-700">Checking your store stock & sales history</span>
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Input Box */}
      <div className="ledger-card p-2 flex items-center gap-2 border border-slate-200/80 bg-white shadow-lg shadow-slate-200/50">
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && send()}
          placeholder="Ask about reorder items, stockout risks, or product forecasts…"
          className="border-none focus:ring-0 focus:shadow-none bg-transparent px-4 py-3 text-sm font-medium text-slate-800 placeholder-slate-400"
        />
        <button
          disabled={loading || !input.trim()}
          onClick={() => send()}
          className="btn-primary shrink-0 flex items-center gap-2 px-6 py-3 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span>Send</span>
          <Send className="w-4 h-4" />
        </button>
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

  const handleDetailsUpdated = (updatedShop, updatedUsername) => {
    setShop(updatedShop);
    setUser((prev) => {
      if (!prev) return prev;
      const nextUser = {
        ...prev,
        username: updatedUsername || updatedShop.username || prev.username,
        shop_name: updatedShop.name,
      };
      localStorage.setItem("forecastiq_user", JSON.stringify(nextUser));
      return nextUser;
    });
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
      <Sidebar page={page} setPage={navigateTo} shop={shop} user={user} onLogout={handleLogout} onDetailsUpdated={handleDetailsUpdated} />
      <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full overflow-x-hidden flex flex-col min-h-screen">
        {pages[page]}
        <footer className="mt-auto pt-10 pb-2 text-center text-xs text-[var(--ink-soft)]">
          © {new Date().getFullYear()} ForecastIQ. All rights reserved.
        </footer>
      </div>
    </div>
  );
}
