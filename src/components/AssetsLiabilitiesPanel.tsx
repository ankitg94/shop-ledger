import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Download,
  Edit3,
  Landmark,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useShop } from '../store/ShopContext';
import {
  computeFinancialSummary,
  formatCurrency,
  getLocalTodayYmd,
} from '../store/shopLogic';
import type { MoneyRecord, MoneyRecordType } from '../types/shop';

const ASSET_CATEGORIES = [
  'Capital / Investment',
  'Cash & Bank',
  'Shop Equipment',
  'Security Deposit',
  'Other Asset',
] as const;

const LIABILITY_CATEGORIES = [
  'Supplier Payable',
  'Bank / Personal Loan',
  'Rent / Utility Due',
  'Tax / Staff Due',
  'Other Liability',
] as const;

export function AssetsLiabilitiesPanel() {
  const { state, addOrUpdateMoneyRecord, deleteMoneyRecord } = useShop();
  const sym = state.settings.currencySymbol;
  const records = state.moneyRecords ?? [];

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | MoneyRecordType>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<MoneyRecord | null>(null);

  const [form, setForm] = useState<{
    type: MoneyRecordType;
    title: string;
    category: string;
    amount: string;
    date: string;
    notes: string;
  }>({
    type: 'asset',
    title: '',
    category: ASSET_CATEGORIES[0],
    amount: '',
    date: getLocalTodayYmd(),
    notes: '',
  });

  const summary = useMemo(() => computeFinancialSummary(state), [state]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (typeFilter !== 'all' && r.type !== typeFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        (r.notes ?? '').toLowerCase().includes(q) ||
        r.date.includes(q)
      );
    });
  }, [records, search, typeFilter]);

  const assetCount = useMemo(
    () => records.filter((r) => r.type === 'asset').length,
    [records],
  );
  const liabilityCount = records.length - assetCount;

  const openAddModal = (initialType: MoneyRecordType = 'asset') => {
    setEditing(null);
    setError(null);
    setForm({
      type: initialType,
      title: '',
      category:
        initialType === 'asset'
          ? ASSET_CATEGORIES[0]
          : LIABILITY_CATEGORIES[0],
      amount: '',
      date: getLocalTodayYmd(),
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (rec: MoneyRecord) => {
    setEditing(rec);
    setError(null);
    setForm({
      type: rec.type,
      title: rec.title,
      category: rec.category,
      amount: String(rec.amount),
      date: rec.date,
      notes: rec.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !form.title.trim()) return;
    setError(null);
    setSaving(true);
    try {
      await addOrUpdateMoneyRecord({
        id: editing?.id,
        type: form.type,
        title: form.title,
        category: form.category,
        amount: Number(form.amount) || 0,
        date: form.date || getLocalTodayYmd(),
        notes: form.notes,
      });
      setModalOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save money record.',
      );
    } finally {
      setSaving(false);
    }
  };

  const categoryPresets =
    form.type === 'asset' ? ASSET_CATEGORIES : LIABILITY_CATEGORIES;

  return (
    <div>
      {/* Financial Summary KPI Grid */}
      <div className="kpi-grid">
        <div className="kpi-card inv-kpi-card emerald">
          <div className="kpi-top">
            <span>Assets (Investment & Cash)</span>
            <span className="inv-kpi-icon emerald">
              <ArrowUpRight size={15} />
            </span>
          </div>
          <div
            className="kpi-value tabular"
            style={{ color: 'var(--success)' }}
          >
            {formatCurrency(summary.totalAssets, sym)}
          </div>
          <div className="kpi-meta">
            {assetCount} {assetCount === 1 ? 'entry' : 'entries'} recorded
          </div>
        </div>

        <div className="kpi-card inv-kpi-card">
          <div className="kpi-top">
            <span>Stock Cost + Market Udhar</span>
            <span className="inv-kpi-icon">
              <Package size={15} />
            </span>
          </div>
          <div className="kpi-value tabular">
            {formatCurrency(
              summary.stockCostValue + summary.customerReceivables,
              sym,
            )}
          </div>
          <div className="kpi-meta">
            Stock: {formatCurrency(summary.stockCostValue, sym)} · Udhar:{' '}
            {formatCurrency(summary.customerReceivables, sym)}
          </div>
        </div>

        <div className="kpi-card inv-kpi-card danger">
          <div className="kpi-top">
            <span>Liabilities (Loans & Dues)</span>
            <span className="inv-kpi-icon danger">
              <ArrowDownLeft size={15} />
            </span>
          </div>
          <div
            className="kpi-value tabular"
            style={{ color: summary.totalLiabilities > 0 ? 'var(--danger)' : undefined }}
          >
            {formatCurrency(summary.totalLiabilities, sym)}
          </div>
          <div className="kpi-meta">
            {liabilityCount} {liabilityCount === 1 ? 'entry' : 'entries'} owed
          </div>
        </div>

        <div
          className={`kpi-card inv-kpi-card ${summary.netShopCapital < 0 ? 'danger' : 'emerald'}`}
        >
          <div className="kpi-top">
            <span>Net Shop Money (Equity)</span>
            <span
              className={`inv-kpi-icon ${summary.netShopCapital < 0 ? 'danger' : 'emerald'}`}
            >
              <Wallet size={15} />
            </span>
          </div>
          <div
            className="kpi-value tabular"
            style={{
              color:
                summary.netShopCapital < 0
                  ? 'var(--danger)'
                  : 'var(--success)',
            }}
          >
            {formatCurrency(summary.netShopCapital, sym)}
          </div>
          <div className="kpi-meta">
            Assets + Stock + Udhar − Liabilities
          </div>
        </div>
      </div>

      {/* Main Assets & Liabilities Ledger Card */}
      <div className="card inv-card">
        <div className="inv-toolbar">
          <div className="inv-toolbar-top">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                flex: '1 1 260px',
                flexWrap: 'wrap',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  minWidth: 180,
                  flex: '1 1 240px',
                  maxWidth: 420,
                }}
              >
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: 11,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 34 }}
                  placeholder="Search investment, loan, category, or notes..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <span className="inv-count-pill tabular">
                {filteredRecords.length} of {records.length} records
              </span>
            </div>

            <div
              className="inv-header-actions"
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
            >
              <button
                type="button"
                className="btn"
                disabled={filteredRecords.length === 0}
                onClick={async () => {
                  const { downloadMoneyLedgerPdf } = await import(
                    '../utils/pdfExport'
                  );
                  downloadMoneyLedgerPdf(
                    filteredRecords,
                    summary,
                    state.settings,
                  );
                }}
              >
                <Download size={15} />
                Download PDF
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => openAddModal('asset')}
              >
                <Plus size={15} />
                Add Asset / Liability
              </button>
            </div>
          </div>

          <div className="inv-filter-strip">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(
                [
                  ['all', `All (${records.length})`],
                  ['asset', `Assets / Investment (${assetCount})`],
                  ['liability', `Liabilities (${liabilityCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`btn btn-sm ${
                    typeFilter === key ? 'btn-primary' : ''
                  }`}
                  onClick={() => setTypeFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="empty-state">
            No asset or liability records yet. Click &ldquo;Add Asset /
            Liability&rdquo; to track investments, cash, loans, and payables.
          </div>
        ) : (
          <>
            <div className="table-wrap money-desktop-table">
              <table className="table inv-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Type</th>
                    <th>Category</th>
                    <th>Date</th>
                    <th>Notes</th>
                    <th className="num">Amount</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map((rec) => {
                    const isAsset = rec.type === 'asset';
                    return (
                      <tr
                        key={rec.id}
                        className={isAsset ? undefined : 'inv-row-out'}
                      >
                        <td>
                          <div className="inv-product-cell">
                            <div
                              className={`inv-avatar ${isAsset ? 'inv-tone-3' : 'inv-tone-4'}`}
                              style={{ width: 28, height: 28, fontSize: 12 }}
                              aria-hidden="true"
                            >
                              {isAsset ? (
                                <ArrowUpRight size={14} />
                              ) : (
                                <ArrowDownLeft size={14} />
                              )}
                            </div>
                            <span style={{ fontWeight: 650 }}>{rec.title}</span>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`badge ${isAsset ? 'badge-success' : 'badge-danger'}`}
                          >
                            {isAsset ? 'Asset (+)' : 'Liability (-)'}
                          </span>
                        </td>
                        <td>
                          <span className="badge badge-neutral">
                            {rec.category}
                          </span>
                        </td>
                        <td className="tabular">
                          <span className="inv-date-chip">
                            <Calendar size={11} />
                            {rec.date}
                          </span>
                        </td>
                        <td
                          style={{
                            maxWidth: 260,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            color: 'var(--text-secondary)',
                          }}
                          title={rec.notes}
                        >
                          {rec.notes || '—'}
                        </td>
                        <td
                          className="num tabular"
                          style={{
                            fontWeight: 700,
                            color: isAsset
                              ? 'var(--success)'
                              : 'var(--danger)',
                          }}
                        >
                          {isAsset ? '+' : '-'}
                          {formatCurrency(rec.amount, sym)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="inv-action-group">
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: '4px 8px' }}
                              onClick={() => openEditModal(rec)}
                              title="Edit record"
                            >
                              <Edit3 size={14} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{
                                padding: '4px 7px',
                                color: 'var(--danger)',
                              }}
                              title="Delete record"
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Delete "${rec.title}" (${formatCurrency(rec.amount, sym)})?`,
                                  )
                                ) {
                                  deleteMoneyRecord(rec.id);
                                }
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="money-mobile-list inv-cards-grid">
              {filteredRecords.map((rec) => {
                const isAsset = rec.type === 'asset';
                return (
                  <div
                    key={rec.id}
                    className={`inv-mobile-card ${isAsset ? '' : 'out'}`}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 8,
                      }}
                    >
                      <div className="inv-product-cell" style={{ flex: 1 }}>
                        <div
                          className={`inv-avatar ${isAsset ? 'inv-tone-3' : 'inv-tone-4'}`}
                          aria-hidden="true"
                        >
                          {isAsset ? (
                            <ArrowUpRight size={15} />
                          ) : (
                            <ArrowDownLeft size={15} />
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            {rec.title}
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              gap: 5,
                              flexWrap: 'wrap',
                              marginTop: 4,
                            }}
                          >
                            <span
                              className={`badge ${isAsset ? 'badge-success' : 'badge-danger'}`}
                            >
                              {isAsset ? 'Asset (+)' : 'Liability (-)'}
                            </span>
                            <span className="badge badge-neutral">
                              {rec.category}
                            </span>
                          </div>
                        </div>
                      </div>
                      <strong
                        className="tabular"
                        style={{
                          fontSize: 15,
                          color: isAsset ? 'var(--success)' : 'var(--danger)',
                        }}
                      >
                        {isAsset ? '+' : '-'}
                        {formatCurrency(rec.amount, sym)}
                      </strong>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span className="inv-date-chip">
                        <Calendar size={11} />
                        {rec.date}
                      </span>
                      {rec.notes && (
                        <span
                          style={{
                            fontSize: 12,
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {rec.notes}
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <div className="inv-action-group">
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '4px 8px' }}
                          onClick={() => openEditModal(rec)}
                        >
                          <Edit3 size={14} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{
                            padding: '4px 7px',
                            color: 'var(--danger)',
                          }}
                          onClick={() => {
                            if (
                              window.confirm(
                                `Delete "${rec.title}" (${formatCurrency(rec.amount, sym)})?`,
                              )
                            ) {
                              deleteMoneyRecord(rec.id);
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Asset or Liability Modal */}
      {modalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!saving) setModalOpen(false);
          }}
        >
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmit}
          >
            <div className="modal-header">
              <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Landmark size={17} color="var(--primary)" />
                {editing ? 'Edit Money Record' : 'Add Asset or Liability'}
              </h3>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ padding: 6 }}
                disabled={saving}
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>
            <div
              className="modal-body"
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              {error && (
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'var(--danger-soft)',
                    color: 'var(--danger)',
                    fontSize: 13,
                    fontWeight: 500,
                  }}
                >
                  {error}
                </div>
              )}

              <div>
                <label className="field-label">Record Type *</label>
                <div className="form-grid">
                  <button
                    type="button"
                    className={`btn ${form.type === 'asset' ? 'btn-primary' : ''}`}
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        type: 'asset',
                        category:
                          prev.type === 'liability'
                            ? ASSET_CATEGORIES[0]
                            : prev.category,
                      }))
                    }
                  >
                    <ArrowUpRight size={15} />
                    Asset (Investment / Cash)
                  </button>
                  <button
                    type="button"
                    className={`btn ${form.type === 'liability' ? 'btn-danger' : ''}`}
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        type: 'liability',
                        category:
                          prev.type === 'asset'
                            ? LIABILITY_CATEGORIES[0]
                            : prev.category,
                      }))
                    }
                  >
                    <ArrowDownLeft size={15} />
                    Liability (Loan / Due)
                  </button>
                </div>
              </div>

              <div>
                <label className="field-label">Title *</label>
                <input
                  className="input"
                  required
                  autoFocus
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={
                    form.type === 'asset'
                      ? 'e.g. Shop Opening Investment, Counter Cash'
                      : 'e.g. Wholesaler Credit Due, Shop Bank Loan'
                  }
                />
              </div>

              <div>
                <label className="field-label">Category</label>
                <input
                  className="input"
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value })
                  }
                  placeholder="Enter or select category"
                />
                <div
                  style={{
                    display: 'flex',
                    gap: 5,
                    flexWrap: 'wrap',
                    marginTop: 6,
                  }}
                >
                  {categoryPresets.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`btn btn-sm ${form.category === cat ? 'btn-primary' : ''}`}
                      style={{ padding: '2px 8px', fontSize: 11.5 }}
                      onClick={() => setForm({ ...form, category: cat })}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-grid">
                <div>
                  <label className="field-label">Amount ({sym}) *</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    className="input tabular"
                    value={form.amount}
                    onChange={(e) =>
                      setForm({ ...form, amount: e.target.value })
                    }
                    placeholder="0"
                  />
                </div>
                <div>
                  <label className="field-label">Date</label>
                  <input
                    type="date"
                    className="input"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="field-label">Notes (optional)</label>
                <textarea
                  rows={2}
                  className="textarea"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Any details like bank account, supplier name, EMI info..."
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn"
                disabled={saving}
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving && <Loader2 size={14} className="spin" />}
                {saving ? 'Saving...' : 'Save Record'}
              </button>
            </div>
          </form>
        </div>
      )}

      {saving && (
        <div
          className="saving-blur-overlay"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="saving-loader-card">
            <Loader2
              size={30}
              className="spin"
              style={{ color: 'var(--primary)' }}
            />
            <strong>
              {editing ? 'Updating record...' : 'Saving money record...'}
            </strong>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Saving to database, please wait
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
