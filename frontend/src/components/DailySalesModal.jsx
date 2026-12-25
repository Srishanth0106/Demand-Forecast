import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Calendar, CheckCircle2, AlertTriangle, RefreshCw, Ban } from 'lucide-react';
import api from '../services/api';

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function DailySalesModal({ shop, initialDate, onClose, onSavedAndRefresh }) {
  const today = getTodayIso();
  const [selectedDate, setSelectedDate] = useState(initialDate || today);
  const [sheet, setSheet] = useState(null);
  const [edits, setEdits] = useState({});
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [autoRegenerate, setAutoRegenerate] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  const loadSheet = useCallback(async () => {
    if (!shop || !selectedDate) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/api/sales/status', {
        params: { shop_id: shop.id, date: selectedDate },
      });
      const data = res.data.sheet;
      setSheet(data);
      const initialEdits = {};
      (data?.rows || []).forEach((r) => {
        initialEdits[r.product_id] = {
          quantity_sold: r.quantity_sold !== null && r.quantity_sold !== undefined ? String(r.quantity_sold) : '',
          selling_price: String(r.selling_price ?? r.default_price ?? ''),
          discount_percentage: String(r.discount_percentage ?? 0),
          confirm_zero: Boolean(r.is_zero_confirmed),
          dirty: false,
        };
      });
      setEdits(initialEdits);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load daily sales sheet.');
    } finally {
      setLoading(false);
    }
  }, [shop, selectedDate]);

  useEffect(() => {
    loadSheet();
  }, [loadSheet]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const updateRowEdit = (productId, patch) => {
    setEdits((prev) => ({
      ...prev,
      [productId]: {
        ...(prev[productId] || {}),
        ...patch,
        dirty: true,
      },
    }));
  };

  const handleSaveSingleEdit = async (row) => {
    const e = edits[row.product_id];
    if (!e) return;
    const qty = Number(e.quantity_sold);
    if (e.quantity_sold === '' || !Number.isFinite(qty) || qty < 0) {
      setError(`Enter a valid non-negative quantity for ${row.product_name}.`);
      return;
    }
    if (qty === 0 && !e.confirm_zero) {
      setError(`Please check "Confirm 0" for ${row.product_name} to record confirmed zero sales.`);
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await api.put(`/api/sales/${row.sale_id}`, {
        quantity_sold: qty,
        selling_price: Number(e.selling_price),
        discount_percentage: Number(e.discount_percentage || 0),
        confirm_zero: e.confirm_zero,
        adjust_inventory: selectedDate === today,
        auto_regenerate: autoRegenerate,
      });
      setMessage(`Updated sales record for ${row.product_name} on ${selectedDate}.`);
      await loadSheet();
      if (onSavedAndRefresh) onSavedAndRefresh(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update record.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAllDirty = async () => {
    if (!sheet) return;
    const newEntries = [];
    const editEntries = [];

    for (const row of sheet.rows) {
      const e = edits[row.product_id];
      if (!e || !e.dirty) continue;
      if (e.quantity_sold === '') continue;

      const qty = Number(e.quantity_sold);
      if (!Number.isFinite(qty) || qty < 0) {
        setError(`Invalid quantity for ${row.product_name}.`);
        return;
      }
      if (qty === 0 && !e.confirm_zero) {
        setError(`Zero sales entered for ${row.product_name} — check "Confirm 0" to confirm.`);
        return;
      }

      const payload = {
        product_id: row.product_id,
        quantity_sold: qty,
        selling_price: Number(e.selling_price || row.default_price),
        discount_percentage: Number(e.discount_percentage || 0),
        confirm_zero: Boolean(e.confirm_zero),
        overwrite: Boolean(row.sale_id),
      };
      if (row.sale_id) editEntries.push(payload);
      else newEntries.push(payload);
    }

    const allEntries = [...newEntries, ...editEntries];
    if (allEntries.length === 0) {
      setError('Enter or edit at least one product quantity before saving.');
      return;
    }

    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.post('/api/sales', {
        date: selectedDate,
        entries: allEntries,
        auto_regenerate: autoRegenerate,
      });
      const regenNote = res.data.forecast_regeneration
        ? res.data.forecast_regeneration.error
          ? ` (Forecast warning: ${res.data.forecast_regeneration.error})`
          : ` Forecasts regenerated for ${res.data.forecast_regeneration.regenerated_products} product(s).`
        : '';
      setMessage(`Saved ${res.data.saved_count} sales record(s) for ${selectedDate}.${regenNote}`);
      await loadSheet();
      if (onSavedAndRefresh) onSavedAndRefresh(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save daily sales.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDayStatus = async (nextStatus) => {
    setSaving(true);
    setError(null);
    try {
      await api.post('/api/sales/day-status', {
        shop_id: shop.id,
        date: selectedDate,
        status: nextStatus,
      });
      setMessage(`Marked ${selectedDate} as ${nextStatus}.`);
      await loadSheet();
      if (onSavedAndRefresh) onSavedAndRefresh(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not update day status.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmMissingAsZero = async () => {
    if (!window.confirm(`Confirm all unentered products on ${selectedDate} as 0 sales?`)) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.post('/api/sales/confirm-zero', {
        shop_id: shop.id,
        date: selectedDate,
      });
      setMessage(`Confirmed zero sales for ${res.data.confirmed_zero_count} product(s) on ${selectedDate}.`);
      await loadSheet();
      if (onSavedAndRefresh) onSavedAndRefresh(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not confirm zero sales.');
    } finally {
      setSaving(false);
    }
  };

  const filteredRows = (sheet?.rows || []).filter((r) => {
    const matchesSearch = r.product_name.toLowerCase().includes(search.trim().toLowerCase());
    const matchesStatus = statusFilter === 'all' || r.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return createPortal(
    <div
      className="fixed inset-0 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 z-50"
      onClick={onClose}
    >
      <div
        className="ledger-card p-6 max-w-5xl w-full max-h-[90vh] flex flex-col border-2 border-[var(--bazaar-green)] shadow-2xl relative fade-in"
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

        <div className="flex flex-wrap items-center justify-between gap-4 pr-8 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[var(--bazaar-green)]" />
              <h2 className="font-display font-800 text-xl">Update Daily Actual Sales</h2>
            </div>
            <p className="text-xs text-[var(--ink-soft)] mt-1">
              Record or edit real daily sales. Missing records are never treated as zero unless explicitly confirmed.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-mono uppercase text-[var(--ink-soft)]">Sales Date</label>
            <input
              type="date"
              max={today}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-44 font-semibold"
            />
          </div>
        </div>

        {sheet && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#F4F7FE] border border-[var(--line)] mb-4 text-xs">
            <div className="flex flex-wrap items-center gap-3 font-mono">
              <span>Recorded: <strong className="text-emerald-700">{sheet.summary.recorded_count}</strong></span>
              <span>Confirmed Zero: <strong className="text-amber-700">{sheet.summary.confirmed_zero_count}</strong></span>
              <span>Not Entered: <strong className="text-rose-700">{sheet.summary.missing_count}</strong></span>
              <span>Day Status: <strong className="uppercase">{sheet.day_status}</strong></span>
            </div>
            <div className="flex flex-wrap gap-2">
              {sheet.day_status !== 'closed' ? (
                <button
                  type="button"
                  onClick={() => handleToggleDayStatus('closed')}
                  disabled={saving}
                  className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1"
                >
                  <Ban className="w-3.5 h-3.5" /> Mark Store Closed
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleToggleDayStatus('open')}
                  disabled={saving}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  Reopen Day
                </button>
              )}
              {sheet.summary.missing_count > 0 && sheet.day_status !== 'closed' && (
                <button
                  type="button"
                  onClick={handleConfirmMissingAsZero}
                  disabled={saving}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  Confirm Missing as 0
                </button>
              )}
            </div>
          </div>
        )}

        {message && (
          <div className="mb-3 p-3 rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-200 text-xs font-semibold flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 shrink-0" /> {message}</span>
            {onSavedAndRefresh && (
              <button
                type="button"
                onClick={() => onSavedAndRefresh(true)}
                className="text-xs font-bold underline cursor-pointer shrink-0"
              >
                Regenerate All &amp; Refresh Dashboard
              </button>
            )}
          </div>
        )}
        {error && (
          <div className="mb-3 p-3 rounded-xl bg-rose-50 text-rose-900 border border-rose-200 text-xs font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 mb-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter products..."
            className="w-full sm:flex-1 min-w-0"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-52 shrink-0"
          >
            <option value="all">All Statuses</option>
            <option value="not_entered">Missing / Not Entered</option>
            <option value="recorded">Sales Recorded</option>
            <option value="confirmed_zero">Confirmed Zero</option>
          </select>
        </div>

        {sheet?.day_status === 'closed' && (
          <div className="mb-3 p-2.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-xs font-semibold">
            Store is marked CLOSED on {selectedDate}. Reopen the day to record or edit sales.
          </div>
        )}

        <div className="flex-1 overflow-y-auto border border-[var(--line)] rounded-xl">
          {loading ? (
            <div className="p-8 text-center text-xs font-mono text-[var(--ink-soft)]">Loading products for {selectedDate}…</div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-[#F4F7FE] sticky top-0 z-10">
                <tr className="text-left font-mono uppercase text-[var(--ink-soft)] border-b border-[var(--line)]">
                  <th className="py-2.5 px-3">Product</th>
                  <th className="px-2">Status</th>
                  <th className="px-2 w-28">Qty Sold</th>
                  <th className="px-2 w-28">Price (₹)</th>
                  <th className="px-2 w-24">Disc %</th>
                  <th className="px-2 text-center">Confirm 0</th>
                  <th className="px-3 text-right">Edit</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => {
                  const e = edits[row.product_id] || {};
                  const qtyNum = Number(e.quantity_sold);
                  const isZeroVal = e.quantity_sold !== '' && Number.isFinite(qtyNum) && qtyNum === 0;
                  return (
                    <tr key={row.product_id} className="border-b border-[var(--line)] last:border-0">
                      <td className="py-2 px-3">
                        <div className="font-semibold text-[var(--ink)]">{row.product_name}</div>
                        <div className="text-[10px] text-[var(--ink-soft)]">{row.category}</div>
                      </td>
                      <td className="px-2">
                        {row.status === 'recorded' && <span className="stamp stamp-low">RECORDED</span>}
                        {row.status === 'confirmed_zero' && <span className="stamp stamp-medium">ZERO</span>}
                        {row.status === 'not_entered' && <span className="stamp stamp-high">MISSING</span>}
                      </td>
                      <td className="px-2">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          placeholder="Qty"
                          disabled={sheet?.day_status === 'closed'}
                          value={e.quantity_sold ?? ''}
                          onChange={(ev) => updateRowEdit(row.product_id, {
                            quantity_sold: ev.target.value,
                            confirm_zero: ev.target.value === '0' ? e.confirm_zero : false,
                          })}
                          className="py-1 px-2 text-xs font-mono"
                        />
                      </td>
                      <td className="px-2">
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          disabled={sheet?.day_status === 'closed'}
                          value={e.selling_price ?? ''}
                          onChange={(ev) => updateRowEdit(row.product_id, { selling_price: ev.target.value })}
                          className="py-1 px-2 text-xs font-mono"
                        />
                      </td>
                      <td className="px-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          disabled={sheet?.day_status === 'closed'}
                          value={e.discount_percentage ?? '0'}
                          onChange={(ev) => updateRowEdit(row.product_id, { discount_percentage: ev.target.value })}
                          className="py-1 px-2 text-xs font-mono"
                        />
                      </td>
                      <td className="px-2 text-center">
                        <input
                          type="checkbox"
                          style={{ width: 'auto' }}
                          disabled={sheet?.day_status === 'closed'}
                          checked={Boolean(e.confirm_zero)}
                          onChange={(ev) => {
                            const checked = ev.target.checked;
                            updateRowEdit(row.product_id, {
                              confirm_zero: checked,
                              quantity_sold: checked ? '0' : (e.quantity_sold === '0' ? '' : e.quantity_sold),
                            });
                          }}
                          title="Explicitly confirm zero sales"
                        />
                      </td>
                      <td className="px-3 text-right">
                        {row.sale_id && e.dirty && (
                          <button
                            type="button"
                            onClick={() => handleSaveSingleEdit(row)}
                            disabled={saving}
                            className="px-2.5 py-1 rounded bg-[var(--brand-primary)] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Update
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={autoRegenerate}
              onChange={(e) => setAutoRegenerate(e.target.checked)}
            />
            Automatically regenerate forecasts for updated products
          </label>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-secondary text-xs py-2 px-4">
              Close
            </button>
            <button
              type="button"
              onClick={handleSaveAllDirty}
              disabled={saving || sheet?.day_status === 'closed'}
              className="btn-primary text-xs py-2 px-5 flex items-center gap-1.5"
            >
              {saving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              {saving ? 'Saving…' : 'Save Daily Sales'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
