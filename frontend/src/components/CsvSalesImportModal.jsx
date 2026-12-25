import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';
import api from '../services/api';

export default function CsvSalesImportModal({ shop, onClose, onImportedAndRefresh }) {
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [autoRegenerate, setAutoRegenerate] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const runPreview = async (text) => {
    if (!text.trim()) return;
    setLoading(true);
    setError(null);
    setImportResult(null);
    try {
      const res = await api.post('/api/sales/import', {
        shop_id: shop?.id,
        csv_text: text,
        dry_run: true,
      });
      setPreview(res.data);
    } catch (err) {
      setPreview(null);
      setError(err.response?.data?.detail || 'CSV validation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      setCsvText(text);
      runPreview(text);
    };
    reader.readAsText(file);
  };

  const handleCommitImport = async () => {
    if (!csvText.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.post('/api/sales/import', {
        shop_id: shop?.id,
        csv_text: csvText,
        dry_run: false,
        auto_regenerate: autoRegenerate,
      });
      setImportResult(res.data);
      setPreview(res.data);
      if (onImportedAndRefresh) onImportedAndRefresh(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to import sales CSV.');
    } finally {
      setLoading(false);
    }
  };

  const downloadSample = () => {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const sample = [
      'product_name,date,quantity_sold,selling_price,discount_percentage,confirm_zero',
      `Milk 1L,${yesterday},32,58.5,0,false`,
      `Brown Bread,${yesterday},45,42.0,5,false`,
      `Aluminium Foil,${yesterday},0,124.95,0,true`,
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'daily_sales_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return createPortal(
    <div
      className="fixed inset-0 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 z-50"
      onClick={onClose}
    >
      <div
        className="ledger-card p-6 max-w-4xl w-full max-h-[90vh] flex flex-col border-2 border-[var(--brand-primary)] shadow-2xl relative fade-in"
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

        <div className="flex flex-wrap items-center justify-between gap-3 pr-8 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-[var(--brand-primary)]" />
              <h2 className="font-display font-800 text-xl">Import Daily Sales CSV</h2>
            </div>
            <p className="text-xs text-[var(--ink-soft)] mt-1">
              Required columns: <code>product_name</code> (or <code>product_id</code>), <code>date</code>, <code>quantity_sold</code>. Optional: <code>selling_price</code>, <code>discount_percentage</code>, <code>revenue</code>, <code>confirm_zero</code>.
            </p>
          </div>
          <button type="button" onClick={downloadSample} className="btn-secondary text-xs py-1.5 px-3">
            Download Template CSV
          </button>
        </div>

        <div className="p-4 rounded-xl border-2 border-dashed border-[var(--line)] bg-[#F4F7FE] mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Upload className="w-5 h-5 text-[var(--brand-primary)]" />
            <div>
              <div className="text-xs font-semibold">{fileName || 'Choose a .csv file to validate & preview'}</div>
              <div className="text-[11px] text-[var(--ink-soft)]">All rows are validated for catalog match, date validity, and duplicates before import.</div>
            </div>
          </div>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="w-auto text-xs"
          />
        </div>

        {error && (
          <div className="mb-3 p-3 rounded-xl bg-rose-50 text-rose-900 border border-rose-200 text-xs font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        {importResult && !importResult.dry_run && (
          <div className="mb-3 p-3 rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-200 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Imported {importResult.imported_count} valid record(s); rejected {importResult.rejected_count} invalid/duplicate row(s).
            </span>
            {onImportedAndRefresh && (
              <button
                type="button"
                onClick={() => onImportedAndRefresh(true)}
                className="text-xs font-bold underline cursor-pointer"
              >
                Regenerate Forecasts &amp; Refresh Dashboard
              </button>
            )}
          </div>
        )}

        {preview && (
          <div className="flex-1 overflow-y-auto space-y-4">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-xl bg-[#F4F7FE] border border-[var(--line)]">
                <div className="text-[10px] font-mono uppercase text-[var(--ink-soft)]">Total Rows</div>
                <div className="font-display text-xl font-800">{preview.total_rows}</div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-[10px] font-mono uppercase text-emerald-700">Valid Rows</div>
                <div className="font-display text-xl font-800 text-emerald-800">{preview.valid_count}</div>
              </div>
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                <div className="text-[10px] font-mono uppercase text-rose-700">Rejected Rows</div>
                <div className="font-display text-xl font-800 text-rose-800">{preview.rejected_count}</div>
              </div>
            </div>

            {preview.errors?.length > 0 && (
              <div className="border border-rose-200 rounded-xl overflow-hidden">
                <div className="bg-rose-50 px-3 py-2 text-xs font-bold text-rose-900">
                  Validation Errors ({preview.errors.length})
                </div>
                <div className="max-h-40 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left font-mono text-[10px] uppercase text-rose-700 border-b border-rose-100 bg-rose-50/40">
                        <th className="py-1.5 px-3">Row</th>
                        <th className="px-2">Product</th>
                        <th className="px-2">Date</th>
                        <th className="px-3">Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.errors.map((errItem, idx) => (
                        <tr key={idx} className="border-b border-rose-100 last:border-0">
                          <td className="py-1.5 px-3 font-mono">{errItem.row}</td>
                          <td className="px-2 font-semibold">{errItem.product}</td>
                          <td className="px-2 font-mono">{errItem.date}</td>
                          <td className="px-3 text-rose-800">{errItem.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {preview.preview_rows?.length > 0 && (
              <div className="border border-[var(--line)] rounded-xl overflow-hidden">
                <div className="bg-[#F4F7FE] px-3 py-2 text-xs font-bold">
                  Valid Records Preview ({preview.valid_count})
                </div>
                <div className="max-h-48 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left font-mono text-[10px] uppercase text-[var(--ink-soft)] border-b border-[var(--line)]">
                        <th className="py-1.5 px-3">Product</th>
                        <th className="px-2">Date</th>
                        <th className="px-2">Qty</th>
                        <th className="px-2">Price</th>
                        <th className="px-2">Disc %</th>
                        <th className="px-3">Revenue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.preview_rows.map((r, idx) => (
                        <tr key={idx} className="border-b border-[var(--line)] last:border-0">
                          <td className="py-1.5 px-3 font-semibold">{r.product_name}</td>
                          <td className="px-2 font-mono">{r.date}</td>
                          <td className="px-2 font-mono font-bold">{r.quantity_sold}</td>
                          <td className="px-2 font-mono">₹{r.selling_price}</td>
                          <td className="px-2 font-mono">{r.discount_percentage}%</td>
                          <td className="px-3 font-mono text-emerald-700">₹{r.revenue}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={autoRegenerate}
              onChange={(e) => setAutoRegenerate(e.target.checked)}
            />
            Regenerate forecasts for imported products automatically
          </label>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-secondary text-xs py-2 px-4">
              Close
            </button>
            <button
              type="button"
              disabled={loading || !preview || preview.valid_count === 0 || (importResult && !importResult.dry_run)}
              onClick={handleCommitImport}
              className="btn-primary text-xs py-2 px-5 flex items-center gap-1.5"
            >
              {loading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              {loading ? 'Importing…' : `Import ${preview?.valid_count || 0} Valid Records`}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
