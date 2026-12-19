import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Calendar,
  Download,
  Edit3,
  Layers,
  LayoutGrid,
  Loader2,
  Minus,
  Package,
  PackagePlus,
  Plus,
  Rows3,
  Search,
  Table2,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { MiniCalculator } from '../components/MiniCalculator';
import { useShop } from '../store/ShopContext';
import {
  computeProfitMargin,
  formatCurrency,
  formatPackBreakdown,
  getExpiryStatus,
  roundMoney,
  sortProducts,
} from '../store/shopLogic';
import type { ProductSortBy, ProfitMarginInfo } from '../store/shopLogic';
import { Product } from '../types/shop';

function formatMarginBadge(info: ProfitMarginInfo, sym: string): string {
  const sign = info.amount > 0 ? '+' : '';
  const pct =
    info.percent !== null ? ` (${info.percent > 0 ? '+' : ''}${info.percent}%)` : '';
  return `${sign}${formatCurrency(info.amount, sym)}${pct}`;
}

const CATEGORY_TONES = [
  { bg: '#ccfbf1', fg: '#0f766e' },
  { bg: '#e0e7ff', fg: '#3730a3' },
  { bg: '#fef3c7', fg: '#92400e' },
  { bg: '#dcfce7', fg: '#166534' },
  { bg: '#fce7f3', fg: '#9d174d' },
  { bg: '#e0f2fe', fg: '#075985' },
] as const;

function getCategoryTone(category: string) {
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_TONES[hash % CATEGORY_TONES.length];
}

function getStockMeterPercent(product: Product): number {
  if (product.stock <= 0) return 0;
  const target = Math.max(product.lowStockThreshold * 3, 15);
  return Math.min(100, Math.max(8, Math.round((product.stock / target) * 100)));
}

type InventoryViewMode = 'horizontal' | 'vertical' | 'card';

const VIEW_STORAGE_KEY = 'shopledger_inv_view_mode';

function getInitialViewMode(): InventoryViewMode {
  try {
    const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
    if (saved === 'horizontal' || saved === 'vertical' || saved === 'card') {
      return saved;
    }
  } catch {
    // ignore storage restriction
  }
  if (typeof window !== 'undefined' && window.innerWidth <= 820) {
    return 'card';
  }
  return 'horizontal';
}

const UNIT_OPTIONS = [
  'pcs',
  'kg',
  'g',
  'L',
  'ml',
  'pack',
  'bag',
  'bottle',
  'box',
  'bori',
  'peti',
  'dozen',
];
const PACK_UNIT_OPTIONS = [
  '',
  'box',
  'bori',
  'peti',
  'pack',
  'bag',
  'carton',
  'dozen',
];

export function InventoryPage() {
  const { state, addOrUpdateProduct, adjustProductStock, deleteProduct } =
    useShop();
  const sym = state.settings.currencySymbol;

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [subCategoryFilter, setSubCategoryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState<
    'all' | 'low' | 'out' | 'expiring'
  >('all');
  const [sortBy, setSortBy] = useState<ProductSortBy>('date_desc');
  const [viewMode, setViewMode] = useState<InventoryViewMode>(
    getInitialViewMode,
  );

  const changeViewMode = (mode: InventoryViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, mode);
    } catch {
      // ignore storage restriction
    }
  };

  const [modalOpen, setModalOpen] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productError, setProductError] = useState<string | null>(null);
  const [mobileModalTab, setMobileModalTab] = useState<'form' | 'calc'>('form');
  const [calcAppliedNotice, setCalcAppliedNotice] = useState<string | null>(
    null,
  );
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState({
    name: '',
    sku: '',
    category: 'Groceries',
    subCategory: '',
    unit: 'pcs',
    packUnit: '',
    unitsPerPack: '',
    costPrice: '',
    sellingPrice: '',
    wholesalePrice: '',
    stock: '',
    lowStockThreshold: '5',
    mfdDate: '',
    expiryDate: '',
  });

  // Quick restock modal
  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState('10');
  const [restockByPack, setRestockByPack] = useState(false);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    state.products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [state.products]);

  const existingCategories = useMemo(() => {
    const set = new Set<string>();
    state.products.forEach((p) => {
      if (p.category.trim()) set.add(p.category.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [state.products]);

  const subCategoriesForFilter = useMemo(() => {
    if (categoryFilter === 'All') return [];
    const set = new Set<string>();
    state.products.forEach((p) => {
      if (p.category === categoryFilter && p.subCategory?.trim()) {
        set.add(p.subCategory.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [state.products, categoryFilter]);

  const modalSubCategories = useMemo(() => {
    const targetCat = form.category.trim().toLowerCase();
    if (!targetCat) return [];
    const set = new Set<string>();
    state.products.forEach((p) => {
      if (
        p.category.trim().toLowerCase() === targetCat &&
        p.subCategory?.trim()
      ) {
        set.add(p.subCategory.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [state.products, form.category]);

  const productsInSameCategory = useMemo(() => {
    const targetCat = form.category.trim().toLowerCase();
    if (!targetCat) return [];
    return state.products.filter(
      (p) =>
        p.id !== editing?.id && p.category.trim().toLowerCase() === targetCat,
    );
  }, [state.products, form.category, editing?.id]);

  const stats = useMemo(() => {
    let costValue = 0;
    let retailValue = 0;
    let lowCount = 0;
    let outCount = 0;

    for (const p of state.products) {
      const positiveStock = Math.max(0, p.stock);
      costValue += positiveStock * p.costPrice;
      retailValue += positiveStock * p.sellingPrice;
      if (p.stock <= 0) outCount++;
      else if (p.stock <= p.lowStockThreshold) lowCount++;
    }

    return {
      totalSkus: state.products.length,
      costValue: roundMoney(costValue),
      retailValue: roundMoney(retailValue),
      lowCount,
      outCount,
    };
  }, [state.products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = state.products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) {
        return false;
      }
      if (
        subCategoryFilter !== 'All' &&
        (p.subCategory ?? '') !== subCategoryFilter
      ) {
        return false;
      }
      if (stockFilter === 'out' && p.stock > 0) return false;
      if (
        stockFilter === 'low' &&
        (p.stock <= 0 || p.stock > p.lowStockThreshold)
      ) {
        return false;
      }
      if (stockFilter === 'expiring') {
        const expInfo = getExpiryStatus(p.expiryDate);
        if (!expInfo || expInfo.status === 'ok') return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.subCategory ?? '').toLowerCase().includes(q)
      );
    });
    return sortProducts(filtered, sortBy);
  }, [
    state.products,
    search,
    categoryFilter,
    subCategoryFilter,
    stockFilter,
    sortBy,
  ]);

  const openAddModal = () => {
    setEditing(null);
    setProductError(null);
    setMobileModalTab('form');
    setCalcAppliedNotice(null);
    setForm({
      name: '',
      sku: '',
      category:
        categoryFilter !== 'All'
          ? categoryFilter
          : existingCategories[0] || 'Groceries',
      subCategory: subCategoryFilter !== 'All' ? subCategoryFilter : '',
      unit: 'pcs',
      packUnit: '',
      unitsPerPack: '',
      costPrice: '',
      sellingPrice: '',
      wholesalePrice: '',
      stock: '0',
      lowStockThreshold: '5',
      mfdDate: '',
      expiryDate: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditing(product);
    setProductError(null);
    setMobileModalTab('form');
    setCalcAppliedNotice(null);
    setForm({
      name: product.name,
      sku: product.sku,
      category: product.category,
      subCategory: product.subCategory ?? '',
      unit: product.unit,
      packUnit: product.packUnit ?? '',
      unitsPerPack: product.unitsPerPack ? String(product.unitsPerPack) : '',
      costPrice: String(product.costPrice),
      sellingPrice: String(product.sellingPrice),
      wholesalePrice:
        product.wholesalePrice !== undefined
          ? String(product.wholesalePrice)
          : '',
      stock: String(product.stock),
      lowStockThreshold: String(product.lowStockThreshold),
      mfdDate: product.mfdDate ?? '',
      expiryDate: product.expiryDate ?? '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProduct || !form.name.trim()) return;
    if (form.mfdDate && form.expiryDate && form.expiryDate < form.mfdDate) {
      setProductError(
        'Expiry date cannot be earlier than manufacturing date (MFD).',
      );
      return;
    }
    setProductError(null);
    setSavingProduct(true);
    try {
      await addOrUpdateProduct({
        id: editing?.id,
        name: form.name,
        sku: form.sku,
        category: form.category,
        subCategory: form.subCategory || undefined,
        unit: form.unit,
        packUnit: form.packUnit || undefined,
        unitsPerPack: Number(form.unitsPerPack) || undefined,
        costPrice: Number(form.costPrice) || 0,
        sellingPrice: Number(form.sellingPrice) || 0,
        wholesalePrice:
          form.wholesalePrice.trim() !== ''
            ? Number(form.wholesalePrice)
            : undefined,
        stock: Number(form.stock) || 0,
        lowStockThreshold: Number(form.lowStockThreshold) || 0,
        mfdDate: form.mfdDate || undefined,
        expiryDate: form.expiryDate || undefined,
      });
      setModalOpen(false);
    } catch (err) {
      setProductError(
        err instanceof Error
          ? err.message
          : 'Failed to save product. Please try again.'
      );
    } finally {
      setSavingProduct(false);
    }
  };

  const handleRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    const rawQty = Number(restockQty) || 0;
    const multiplier =
      restockByPack &&
      restockTarget.packUnit &&
      restockTarget.unitsPerPack &&
      restockTarget.unitsPerPack > 1
        ? restockTarget.unitsPerPack
        : 1;
    const delta = roundMoney(rawQty * multiplier);
    if (delta !== 0) {
      await adjustProductStock(restockTarget.id, delta);
    }
    setRestockTarget(null);
  };

  return (
    <div>
      {/* KPI Summary */}
      <div className="kpi-grid">
        <div className="kpi-card inv-kpi-card">
          <div className="kpi-top">
            <span>Total Items (SKUs)</span>
            <span className="inv-kpi-icon">
              <Package size={15} />
            </span>
          </div>
          <div className="kpi-value tabular">{stats.totalSkus}</div>
          <div className="kpi-meta">
            {filteredProducts.length} shown in current view
          </div>
        </div>

        <div className="kpi-card inv-kpi-card emerald">
          <div className="kpi-top">
            <span>Stock Value (Cost)</span>
            <span className="inv-kpi-icon emerald">
              <TrendingUp size={15} />
            </span>
          </div>
          <div className="kpi-value tabular">
            {formatCurrency(stats.costValue, sym)}
          </div>
          <div className="kpi-meta">
            Retail value: <strong>{formatCurrency(stats.retailValue, sym)}</strong>
          </div>
        </div>

        <div className="kpi-card inv-kpi-card warn">
          <div className="kpi-top">
            <span>Low Stock Alerts</span>
            <span className="inv-kpi-icon warn">
              <AlertTriangle size={15} />
            </span>
          </div>
          <div
            className="kpi-value tabular"
            style={{ color: stats.lowCount > 0 ? 'var(--warning)' : undefined }}
          >
            {stats.lowCount}
          </div>
          <div className="kpi-meta">At or below alert threshold</div>
        </div>

        <div className="kpi-card inv-kpi-card danger">
          <div className="kpi-top">
            <span>Out of Stock</span>
            <span className="inv-kpi-icon danger">
              <Layers size={15} />
            </span>
          </div>
          <div
            className="kpi-value tabular"
            style={{ color: stats.outCount > 0 ? 'var(--danger)' : undefined }}
          >
            {stats.outCount}
          </div>
          <div className="kpi-meta">Items needing immediate restock</div>
        </div>
      </div>

      {/* Main Table Card */}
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
                    color: '#64748b',
                  }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 34 }}
                  placeholder="Search item name, SKU, or category..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <span className="inv-count-pill tabular">
                {filteredProducts.length} of {state.products.length} items
              </span>
            </div>

            <div
              className="inv-header-actions"
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
            >
              <button
                className="btn"
                disabled={filteredProducts.length === 0}
                onClick={async () => {
                  const { downloadInventoryPdf } = await import(
                    '../utils/pdfExport'
                  );
                  downloadInventoryPdf(filteredProducts, state.settings);
                }}
              >
                <Download size={15} />
                Download PDF
              </button>
              <button className="btn btn-primary" onClick={openAddModal}>
                <PackagePlus size={15} />
                Add Product
              </button>
            </div>
          </div>

          <div className="inv-filter-strip">
            <select
              className="select inv-filter-select"
              style={{ width: 155 }}
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setSubCategoryFilter('All');
              }}
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>

            {subCategoriesForFilter.length > 0 && (
              <select
                className="select inv-filter-select"
                style={{ width: 160 }}
                value={subCategoryFilter}
                onChange={(e) => setSubCategoryFilter(e.target.value)}
              >
                <option value="All">All Sub-Categories</option>
                {subCategoriesForFilter.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            )}

            <select
              className="select inv-filter-select"
              style={{ width: 185 }}
              aria-label="Sort products by"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ProductSortBy)}
            >
              <option value="date_desc">Sort: Newest Date</option>
              <option value="date_asc">Sort: Oldest Date</option>
              <option value="profit_desc">Sort: Highest Profit</option>
              <option value="profit_pct_desc">Sort: Highest Profit %</option>
              <option value="profit_asc">Sort: Lowest / Loss</option>
              <option value="expiry_asc">Sort: Nearest Expiry</option>
              <option value="mfd_desc">Sort: Latest MFD</option>
              <option value="name_asc">Sort: Name (A–Z)</option>
            </select>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(
                [
                  ['all', 'All'],
                  ['low', 'Low Stock'],
                  ['out', 'Out'],
                  ['expiring', 'Expiring / Exp'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  className={`btn btn-sm ${
                    stockFilter === key ? 'btn-primary' : ''
                  }`}
                  onClick={() => setStockFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              className="inv-view-switcher"
              role="group"
              aria-label="Inventory display format"
              style={{ marginLeft: 'auto' }}
            >
              {(
                [
                  {
                    id: 'horizontal',
                    label: 'Horizontal',
                    icon: <Table2 size={13} />,
                  },
                  {
                    id: 'vertical',
                    label: 'Vertical',
                    icon: <Rows3 size={13} />,
                  },
                  {
                    id: 'card',
                    label: 'Cards',
                    icon: <LayoutGrid size={13} />,
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`inv-view-btn ${viewMode === opt.id ? 'active' : ''}`}
                  aria-pressed={viewMode === opt.id}
                  onClick={() => changeViewMode(opt.id)}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {(() => {
          const openRestock = (p: Product) => {
            setRestockTarget(p);
            const hasPack = Boolean(
              p.packUnit && p.unitsPerPack && p.unitsPerPack > 1,
            );
            setRestockByPack(hasPack);
            setRestockQty(hasPack ? '1' : '10');
          };

          const getDetails = (p: Product) => {
            const retailMargin = computeProfitMargin(
              p.costPrice,
              p.sellingPrice,
            );
            const wholesaleMargin =
              p.wholesalePrice !== undefined
                ? computeProfitMargin(p.costPrice, p.wholesalePrice)
                : null;
            const positiveStock = Math.max(0, p.stock);
            const retailStockVal = roundMoney(positiveStock * p.sellingPrice);
            const costStockVal = roundMoney(positiveStock * p.costPrice);
            const packInfo = formatPackBreakdown(p);
            const expiryInfo = getExpiryStatus(p.expiryDate);
            const tone = getCategoryTone(p.category || 'General');
            const meterPct = getStockMeterPercent(p);
            const isOut = p.stock <= 0;
            const isLow = !isOut && p.stock <= p.lowStockThreshold;
            return {
              retailMargin,
              wholesaleMargin,
              retailStockVal,
              costStockVal,
              packInfo,
              expiryInfo,
              tone,
              meterPct,
              isOut,
              isLow,
            };
          };

          const renderDatesBadges = (p: Product, expiryInfo: ReturnType<typeof getExpiryStatus>) => {
            if (!p.mfdDate && !p.expiryDate) {
              return <span style={{ color: 'var(--text-muted)' }}>—</span>;
            }
            return (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                {p.mfdDate && (
                  <span className="inv-date-chip">
                    <Calendar size={11} />
                    MFD: {p.mfdDate}
                  </span>
                )}
                {p.expiryDate && (
                  <span
                    className={`badge ${
                      expiryInfo?.status === 'expired'
                        ? 'badge-danger'
                        : expiryInfo?.status === 'soon'
                          ? 'badge-warning'
                          : 'badge-neutral'
                    }`}
                    style={{
                      width: 'fit-content',
                      fontSize: 10.5,
                      padding: '2px 7px',
                    }}
                  >
                    {expiryInfo?.status === 'expired'
                      ? `Expired (${p.expiryDate})`
                      : expiryInfo?.status === 'soon'
                        ? `Exp ${expiryInfo.daysRemaining === 0 ? 'today' : `in ${expiryInfo.daysRemaining}d`} (${p.expiryDate})`
                        : `Exp: ${p.expiryDate}`}
                  </span>
                )}
              </div>
            );
          };

          const renderActions = (p: Product, showEditLabel = false) => (
            <div className="inv-action-group">
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '4px 6px' }}
                title="Decrease by 1"
                onClick={() => adjustProductStock(p.id, -1)}
              >
                <Minus size={12} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '4px 6px' }}
                title="Increase by 1"
                onClick={() => adjustProductStock(p.id, 1)}
              >
                <Plus size={12} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '4px 8px' }}
                onClick={() => openRestock(p)}
              >
                Restock
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '4px 6px' }}
                onClick={() => openEditModal(p)}
                title="Edit"
              >
                <Edit3 size={14} />
                {showEditLabel && <span>Edit</span>}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '4px 6px', color: 'var(--danger)' }}
                title="Delete"
                onClick={() => {
                  if (window.confirm(`Remove "${p.name}" from inventory?`)) {
                    deleteProduct(p.id);
                  }
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          );

          if (filteredProducts.length === 0) {
            return (
              <div className="empty-state">
                No inventory items found. Click "Add Product" to create one.
              </div>
            );
          }

          if (viewMode === 'horizontal') {
            return (
              <div className="table-wrap">
                <table className="table inv-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Category</th>
                      <th>Dates (MFD / Exp)</th>
                      <th className="num">Prices</th>
                      <th className="num">Profit / Loss</th>
                      <th className="num">Stock</th>
                      <th className="num">Stock Value</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.map((p) => {
                      const d = getDetails(p);
                      return (
                        <tr
                          key={p.id}
                          className={
                            d.isOut
                              ? 'inv-row-out'
                              : d.isLow
                                ? 'inv-row-low'
                                : undefined
                          }
                        >
                          <td>
                            <div className="inv-product-cell">
                              <div
                                className="inv-avatar"
                                style={{
                                  background: d.tone.bg,
                                  color: d.tone.fg,
                                }}
                                aria-hidden="true"
                              >
                                {(p.name.trim()[0] || 'P').toUpperCase()}
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div
                                  style={{
                                    fontWeight: 650,
                                    lineHeight: 1.3,
                                    color: 'var(--text)',
                                  }}
                                >
                                  {p.name}
                                </div>
                                <div
                                  style={{
                                    fontSize: 11,
                                    color: 'var(--text-muted)',
                                    marginTop: 2,
                                  }}
                                >
                                  {p.sku ? `${p.sku} · ` : ''}
                                  {p.unit}
                                  {p.packUnit &&
                                  p.unitsPerPack &&
                                  p.unitsPerPack > 1
                                    ? ` (1 ${p.packUnit}=${p.unitsPerPack})`
                                    : ''}
                                  {p.updatedAt
                                    ? ` · ${new Date(p.updatedAt).toLocaleDateString()}`
                                    : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span
                              className="inv-cat-pill"
                              style={{
                                background: d.tone.bg,
                                color: d.tone.fg,
                              }}
                            >
                              {p.category}
                            </span>
                            {p.subCategory && (
                              <div className="inv-subcat">
                                ↳ {p.subCategory}
                              </div>
                            )}
                          </td>
                          <td className="tabular" style={{ fontSize: 11.5 }}>
                            {renderDatesBadges(p, d.expiryInfo)}
                          </td>
                          <td className="num tabular">
                            <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                              {formatCurrency(p.sellingPrice, sym)}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--text-muted)',
                                marginTop: 2,
                              }}
                            >
                              Cost: {formatCurrency(p.costPrice, sym)}
                              {p.wholesalePrice !== undefined
                                ? ` · WS: ${formatCurrency(p.wholesalePrice, sym)}`
                                : ''}
                            </div>
                          </td>
                          <td className="num tabular">
                            <span
                              className={`badge ${
                                d.retailMargin.status === 'loss'
                                  ? 'badge-danger'
                                  : d.retailMargin.status === 'profit'
                                    ? 'badge-success'
                                    : 'badge-neutral'
                              }`}
                            >
                              {formatMarginBadge(d.retailMargin, sym)}
                            </span>
                            {d.wholesaleMargin && (
                              <div
                                style={{
                                  fontSize: 11,
                                  marginTop: 3,
                                  color:
                                    d.wholesaleMargin.status === 'loss'
                                      ? 'var(--danger)'
                                      : d.wholesaleMargin.status === 'profit'
                                        ? 'var(--success)'
                                        : 'var(--text-muted)',
                                }}
                              >
                                WS: {formatMarginBadge(d.wholesaleMargin, sym)}
                              </div>
                            )}
                          </td>
                          <td className="num">
                            <span
                              className={`badge tabular ${
                                d.isOut
                                  ? 'badge-danger'
                                  : d.isLow
                                    ? 'badge-warning'
                                    : 'badge-success'
                              }`}
                            >
                              {(d.isOut || d.isLow) && (
                                <AlertTriangle size={11} />
                              )}
                              {p.stock} {p.unit}
                            </span>
                            <div className="inv-stock-meter" aria-hidden="true">
                              <div
                                className="inv-stock-meter-fill"
                                style={{
                                  width: `${d.meterPct}%`,
                                  background: d.isOut
                                    ? 'var(--danger)'
                                    : d.isLow
                                      ? 'var(--warning)'
                                      : 'var(--success)',
                                }}
                              />
                            </div>
                            {d.packInfo && (
                              <div
                                style={{
                                  fontSize: 11,
                                  color: 'var(--text-muted)',
                                  marginTop: 3,
                                }}
                              >
                                {d.packInfo}
                              </div>
                            )}
                          </td>
                          <td className="num tabular">
                            <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                              {formatCurrency(d.retailStockVal, sym)}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--text-muted)',
                                marginTop: 2,
                              }}
                            >
                              Cost: {formatCurrency(d.costStockVal, sym)}
                            </div>
                          </td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            {renderActions(p)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          }

          if (viewMode === 'vertical') {
            return (
              <div className="inv-vertical-grid">
                {filteredProducts.map((p) => {
                  const d = getDetails(p);
                  return (
                    <div
                      key={p.id}
                      className={`inv-vertical-card ${d.isOut ? 'out' : d.isLow ? 'low' : ''}`}
                    >
                      <div className="inv-vertical-header">
                        <div className="inv-product-cell" style={{ flex: 1 }}>
                          <div
                            className="inv-avatar"
                            style={{ background: d.tone.bg, color: d.tone.fg }}
                            aria-hidden="true"
                          >
                            {(p.name.trim()[0] || 'P').toUpperCase()}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 14 }}>
                              {p.name}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--text-muted)',
                                marginTop: 2,
                              }}
                            >
                              {p.sku ? `${p.sku} · ` : ''}
                              {p.unit}
                              {p.updatedAt
                                ? ` · ${new Date(p.updatedAt).toLocaleDateString()}`
                                : ''}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`badge tabular ${
                            d.isOut
                              ? 'badge-danger'
                              : d.isLow
                                ? 'badge-warning'
                                : 'badge-success'
                          }`}
                        >
                          {(d.isOut || d.isLow) && <AlertTriangle size={11} />}
                          {p.stock} {p.unit}
                        </span>
                      </div>

                      <table className="inv-vertical-table">
                        <tbody>
                          <tr>
                            <th>Category</th>
                            <td>
                              <span
                                className="inv-cat-pill"
                                style={{
                                  background: d.tone.bg,
                                  color: d.tone.fg,
                                }}
                              >
                                {p.category}
                              </span>
                              {p.subCategory && (
                                <span
                                  style={{
                                    marginLeft: 8,
                                    fontSize: 12,
                                    color: 'var(--text-secondary)',
                                  }}
                                >
                                  ↳ {p.subCategory}
                                </span>
                              )}
                            </td>
                          </tr>
                          <tr>
                            <th>MFD / Expiry</th>
                            <td className="tabular">
                              {renderDatesBadges(p, d.expiryInfo)}
                            </td>
                          </tr>
                          <tr>
                            <th>Prices</th>
                            <td className="tabular">
                              <strong>
                                {formatCurrency(p.sellingPrice, sym)}
                              </strong>{' '}
                              <span style={{ color: 'var(--text-muted)' }}>
                                (Cost: {formatCurrency(p.costPrice, sym)}
                                {p.wholesalePrice !== undefined
                                  ? ` · WS: ${formatCurrency(p.wholesalePrice, sym)}`
                                  : ''}
                                )
                              </span>
                            </td>
                          </tr>
                          <tr>
                            <th>Profit / Loss</th>
                            <td className="tabular">
                              <span
                                className={`badge ${
                                  d.retailMargin.status === 'loss'
                                    ? 'badge-danger'
                                    : d.retailMargin.status === 'profit'
                                      ? 'badge-success'
                                      : 'badge-neutral'
                                }`}
                              >
                                {formatMarginBadge(d.retailMargin, sym)}
                              </span>
                              {d.wholesaleMargin && (
                                <span
                                  style={{
                                    marginLeft: 8,
                                    fontSize: 11.5,
                                    color: 'var(--text-secondary)',
                                  }}
                                >
                                  WS: {formatMarginBadge(d.wholesaleMargin, sym)}
                                </span>
                              )}
                            </td>
                          </tr>
                          <tr>
                            <th>Stock</th>
                            <td className="tabular">
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 8,
                                  flexWrap: 'wrap',
                                }}
                              >
                                <strong>
                                  {p.stock} {p.unit}
                                </strong>
                                {d.packInfo && (
                                  <span
                                    style={{
                                      fontSize: 11.5,
                                      color: 'var(--text-muted)',
                                    }}
                                  >
                                    ({d.packInfo})
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                          <tr>
                            <th>Stock Value</th>
                            <td className="tabular">
                              <strong>
                                {formatCurrency(d.retailStockVal, sym)}
                              </strong>{' '}
                              <span style={{ color: 'var(--text-muted)' }}>
                                (Cost: {formatCurrency(d.costStockVal, sym)})
                              </span>
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      <div className="inv-vertical-footer">
                        <span
                          style={{ fontSize: 11.5, color: 'var(--text-muted)' }}
                        >
                          Quick actions
                        </span>
                        {renderActions(p, true)}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          }

          return (
            <div className="inv-cards-grid">
              {filteredProducts.map((p) => {
                const d = getDetails(p);
                return (
                  <div
                    key={p.id}
                    className={`inv-mobile-card ${d.isOut ? 'out' : d.isLow ? 'low' : ''}`}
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
                          className="inv-avatar"
                          style={{ background: d.tone.bg, color: d.tone.fg }}
                          aria-hidden="true"
                        >
                          {(p.name.trim()[0] || 'P').toUpperCase()}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            {p.name}
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 5,
                              flexWrap: 'wrap',
                              marginTop: 4,
                            }}
                          >
                            <span
                              className="inv-cat-pill"
                              style={{
                                background: d.tone.bg,
                                color: d.tone.fg,
                                fontSize: 10.5,
                                padding: '2px 7px',
                              }}
                            >
                              {p.category}
                              {p.subCategory ? ` / ${p.subCategory}` : ''}
                            </span>
                            {p.sku && (
                              <span
                                style={{
                                  fontSize: 11,
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {p.sku}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <span
                          className={`badge tabular ${
                            d.isOut
                              ? 'badge-danger'
                              : d.isLow
                                ? 'badge-warning'
                                : 'badge-success'
                          }`}
                        >
                          {(d.isOut || d.isLow) && <AlertTriangle size={11} />}
                          {p.stock} {p.unit}
                        </span>
                        <div className="inv-stock-meter" aria-hidden="true">
                          <div
                            className="inv-stock-meter-fill"
                            style={{
                              width: `${d.meterPct}%`,
                              background: d.isOut
                                ? 'var(--danger)'
                                : d.isLow
                                  ? 'var(--warning)'
                                  : 'var(--success)',
                            }}
                          />
                        </div>
                        {d.packInfo && (
                          <div
                            style={{
                              fontSize: 10.5,
                              color: 'var(--text-muted)',
                              marginTop: 3,
                            }}
                          >
                            {d.packInfo}
                          </div>
                        )}
                      </div>
                    </div>

                    {(p.mfdDate || p.expiryDate) && (
                      <div
                        style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                      >
                        {renderDatesBadges(p, d.expiryInfo)}
                      </div>
                    )}

                    <div className="inv-mobile-metrics tabular">
                      <div>
                        <div
                          style={{ color: 'var(--text-muted)', fontSize: 11 }}
                        >
                          Retail / Cost
                        </div>
                        <div>
                          <strong>
                            {formatCurrency(p.sellingPrice, sym)}
                          </strong>{' '}
                          <span style={{ color: 'var(--text-muted)' }}>
                            / {formatCurrency(p.costPrice, sym)}
                          </span>
                        </div>
                        {p.wholesalePrice !== undefined && (
                          <div
                            style={{
                              fontSize: 11,
                              color: 'var(--text-secondary)',
                            }}
                          >
                            WS: {formatCurrency(p.wholesalePrice, sym)}
                          </div>
                        )}
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div
                          style={{ color: 'var(--text-muted)', fontSize: 11 }}
                        >
                          Stock Value
                        </div>
                        <div>
                          <strong>
                            {formatCurrency(d.retailStockVal, sym)}
                          </strong>
                        </div>
                        <div
                          style={{ fontSize: 11, color: 'var(--text-muted)' }}
                        >
                          Cost: {formatCurrency(d.costStockVal, sym)}
                        </div>
                      </div>
                      <div style={{ gridColumn: '1 / -1' }}>
                        <span
                          style={{ color: 'var(--text-muted)', fontSize: 11 }}
                        >
                          Profit / Loss:{' '}
                        </span>
                        <strong
                          style={{
                            color:
                              d.retailMargin.status === 'loss'
                                ? 'var(--danger)'
                                : d.retailMargin.status === 'profit'
                                  ? 'var(--success)'
                                  : 'var(--text-muted)',
                          }}
                        >
                          {formatMarginBadge(d.retailMargin, sym)}
                        </strong>
                        {d.wholesaleMargin && (
                          <span
                            style={{
                              marginLeft: 8,
                              fontSize: 11,
                              color: 'var(--text-secondary)',
                            }}
                          >
                            (WS: {formatMarginBadge(d.wholesaleMargin, sym)})
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                      }}
                    >
                      {renderActions(p, true)}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!savingProduct) setModalOpen(false);
          }}
        >
          <form
            className="modal-card modal-card-wide"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmit}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                {editing ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ padding: 6 }}
                disabled={savingProduct}
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-mobile-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mobileModalTab === 'form'}
                className={`modal-mobile-tab ${mobileModalTab === 'form' ? 'active' : ''}`}
                onClick={() => setMobileModalTab('form')}
              >
                <PackagePlus size={14} />
                Product Form
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileModalTab === 'calc'}
                className={`modal-mobile-tab ${mobileModalTab === 'calc' ? 'active' : ''}`}
                onClick={() => setMobileModalTab('calc')}
              >
                <Calculator size={14} />
                Calculator
              </button>
            </div>
            <div className="modal-body">
              {productError && (
                <div
                  style={{
                    marginBottom: 12,
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'var(--danger-soft, #fee2e2)',
                    color: 'var(--danger)',
                    fontSize: 13,
                    fontWeight: 500,
                  }}
                >
                  {productError}
                </div>
              )}
              {calcAppliedNotice && (
                <div
                  style={{
                    marginBottom: 10,
                    padding: '7px 11px',
                    borderRadius: 8,
                    background: 'var(--success-soft)',
                    color: 'var(--success-ink)',
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  {calcAppliedNotice}
                </div>
              )}
              <div className="product-modal-split">
                <div
                  className={`product-form-pane ${mobileModalTab !== 'form' ? 'product-pane-hidden-mobile' : ''}`}
                  style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                >
              <div>
                <label className="field-label">Product Name *</label>
                <input
                  className="input"
                  required
                  autoFocus
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Basmati Rice (5 kg)"
                />
              </div>

              <div className="form-grid">
                <div>
                  <label className="field-label">SKU / Barcode</label>
                  <input
                    className="input"
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="e.g. GRC-101"
                  />
                </div>
                <div>
                  <label className="field-label">Category *</label>
                  <input
                    className="input"
                    list="inventory-category-list"
                    required
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value })
                    }
                    placeholder="e.g. Dal, Groceries"
                  />
                  <datalist id="inventory-category-list">
                    {existingCategories.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </div>
              </div>

              {existingCategories.length > 0 && (
                <div>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: 'var(--text-muted)',
                      marginBottom: 5,
                    }}
                  >
                    Already listed categories (tap to select):
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {existingCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`btn btn-sm ${
                          form.category.trim().toLowerCase() ===
                          cat.toLowerCase()
                            ? 'btn-primary'
                            : ''
                        }`}
                        style={{ padding: '3px 9px', fontSize: 11.5 }}
                        onClick={() => setForm({ ...form, category: cat })}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="field-label">
                  Sub-Category (optional — e.g. Arhar Dal under Dal)
                </label>
                <input
                  className="input"
                  list="inventory-subcategory-list"
                  value={form.subCategory}
                  onChange={(e) =>
                    setForm({ ...form, subCategory: e.target.value })
                  }
                  placeholder="e.g. Arhar Dal"
                />
                <datalist id="inventory-subcategory-list">
                  {modalSubCategories.map((sub) => (
                    <option key={sub} value={sub} />
                  ))}
                </datalist>
                {modalSubCategories.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      gap: 5,
                      flexWrap: 'wrap',
                      marginTop: 6,
                    }}
                  >
                    {modalSubCategories.map((sub) => (
                      <button
                        key={sub}
                        type="button"
                        className={`btn btn-sm ${
                          form.subCategory.trim().toLowerCase() ===
                          sub.toLowerCase()
                            ? 'btn-primary'
                            : ''
                        }`}
                        style={{ padding: '2px 8px', fontSize: 11.5 }}
                        onClick={() => setForm({ ...form, subCategory: sub })}
                      >
                        {sub}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {productsInSameCategory.length > 0 && (
                <div
                  style={{
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                    borderRadius: 7,
                    padding: '8px 10px',
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <strong>
                    Already in &ldquo;{form.category.trim()}&rdquo; (
                    {productsInSameCategory.length}):
                  </strong>{' '}
                  {productsInSameCategory
                    .slice(0, 6)
                    .map((p) =>
                      p.subCategory ? `${p.name} (${p.subCategory})` : p.name,
                    )
                    .join(', ')}
                  {productsInSameCategory.length > 6 ? '…' : ''}
                </div>
              )}

              <div className="form-grid">
                <div>
                  <label className="field-label">Cost Price ({sym})</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="input tabular"
                    value={form.costPrice}
                    onChange={(e) =>
                      setForm({ ...form, costPrice: e.target.value })
                    }
                    placeholder="0"
                  />
                </div>
                <div>
                  <label className="field-label">
                    Retail Price ({sym}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    className="input tabular"
                    value={form.sellingPrice}
                    onChange={(e) =>
                      setForm({ ...form, sellingPrice: e.target.value })
                    }
                    placeholder="0"
                  />
                </div>
              </div>

              <div className="form-grid">
                <div>
                  <label className="field-label">
                    Wholesale Price ({sym}, optional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="input tabular"
                    value={form.wholesalePrice}
                    onChange={(e) =>
                      setForm({ ...form, wholesalePrice: e.target.value })
                    }
                    placeholder="Leave blank if none"
                  />
                </div>
                <div
                  style={{
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                    borderRadius: 7,
                    padding: '8px 10px',
                    fontSize: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    gap: 3,
                  }}
                >
                  {(() => {
                    const cost = Number(form.costPrice) || 0;
                    const retail = Number(form.sellingPrice) || 0;
                    const rInfo = computeProfitMargin(cost, retail);
                    const hasWs = form.wholesalePrice.trim() !== '';
                    const wInfo = hasWs
                      ? computeProfitMargin(cost, Number(form.wholesalePrice) || 0)
                      : null;
                    return (
                      <>
                        <div className="tabular">
                          Retail{' '}
                          <strong
                            style={{
                              color:
                                rInfo.status === 'loss'
                                  ? 'var(--danger)'
                                  : rInfo.status === 'profit'
                                    ? 'var(--success)'
                                    : 'var(--text-muted)',
                            }}
                          >
                            {rInfo.status === 'loss'
                              ? 'Loss'
                              : rInfo.status === 'profit'
                                ? 'Profit'
                                : 'Even'}
                            : {formatMarginBadge(rInfo, sym)}
                          </strong>
                        </div>
                        {wInfo && (
                          <div className="tabular">
                            Wholesale{' '}
                            <strong
                              style={{
                                color:
                                  wInfo.status === 'loss'
                                    ? 'var(--danger)'
                                    : wInfo.status === 'profit'
                                      ? 'var(--success)'
                                      : 'var(--text-muted)',
                              }}
                            >
                              {wInfo.status === 'loss'
                                ? 'Loss'
                                : wInfo.status === 'profit'
                                  ? 'Profit'
                                  : 'Even'}
                              : {formatMarginBadge(wInfo, sym)}
                            </strong>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              <div className="form-grid">
                <div>
                  <label className="field-label">Current Stock Qty</label>
                  <input
                    type="number"
                    step="any"
                    className="input tabular"
                    value={form.stock}
                    onChange={(e) =>
                      setForm({ ...form, stock: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="field-label">Unit</label>
                  <select
                    className="select"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-grid">
                <div>
                  <label className="field-label">
                    Bulk Pack (Box / Bori / Peti)
                  </label>
                  <select
                    className="select"
                    value={form.packUnit}
                    onChange={(e) =>
                      setForm({ ...form, packUnit: e.target.value })
                    }
                  >
                    {PACK_UNIT_OPTIONS.map((u) => (
                      <option key={u || 'none'} value={u}>
                        {u || 'None (single unit only)'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">
                    Units per {form.packUnit || 'Box / Bori / Peti'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    disabled={!form.packUnit}
                    className="input tabular"
                    value={form.unitsPerPack}
                    onChange={(e) =>
                      setForm({ ...form, unitsPerPack: e.target.value })
                    }
                    placeholder="e.g. 20"
                  />
                </div>
              </div>
              {form.packUnit && Number(form.unitsPerPack) > 1 && (
                <div style={{ fontSize: 12, color: 'var(--primary-ink)' }}>
                  Configured: <strong>1 {form.packUnit}</strong> ={' '}
                  <strong>
                    {form.unitsPerPack} {form.unit}
                  </strong>
                </div>
              )}

              <div className="form-grid">
                <div>
                  <label className="field-label">
                    MFD Date <span style={{ fontWeight: 400 }}>(optional)</span>
                  </label>
                  <input
                    type="date"
                    className="input"
                    value={form.mfdDate}
                    onChange={(e) =>
                      setForm({ ...form, mfdDate: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="field-label">
                    Expiry Date{' '}
                    <span style={{ fontWeight: 400 }}>(optional)</span>
                  </label>
                  <input
                    type="date"
                    className="input"
                    min={form.mfdDate || undefined}
                    value={form.expiryDate}
                    onChange={(e) =>
                      setForm({ ...form, expiryDate: e.target.value })
                    }
                  />
                </div>
              </div>
              {(form.mfdDate || form.expiryDate) && (
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    style={{ fontSize: 11.5, padding: '2px 8px' }}
                    onClick={() =>
                      setForm({ ...form, mfdDate: '', expiryDate: '' })
                    }
                  >
                    Clear MFD & Expiry dates
                  </button>
                </div>
              )}

              <div>
                <label className="field-label">Low Stock Alert Threshold</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  className="input tabular"
                  value={form.lowStockThreshold}
                  onChange={(e) =>
                    setForm({ ...form, lowStockThreshold: e.target.value })
                  }
                />
              </div>
                </div>
                <div
                  className={`product-calc-pane ${mobileModalTab !== 'calc' ? 'product-pane-hidden-mobile' : ''}`}
                >
                  <MiniCalculator
                    onApplyValue={(target, value) => {
                      setForm((prev) => ({
                        ...prev,
                        costPrice: target === 'cost' ? value : prev.costPrice,
                        sellingPrice:
                          target === 'retail' ? value : prev.sellingPrice,
                        wholesalePrice:
                          target === 'wholesale' ? value : prev.wholesalePrice,
                      }));
                      const label =
                        target === 'cost'
                          ? 'Cost Price'
                          : target === 'retail'
                            ? 'Retail Price'
                            : 'Wholesale Price';
                      setCalcAppliedNotice(
                        `Applied ${sym}${value} to ${label}`,
                      );
                      setMobileModalTab('form');
                    }}
                  />
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn"
                disabled={savingProduct}
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingProduct}
              >
                {savingProduct && <Loader2 size={14} className="spin" />}
                {savingProduct ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {savingProduct && (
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
              {editing ? 'Updating product...' : 'Creating product...'}
            </strong>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Saving to database, please wait
            </span>
          </div>
        </div>
      )}

      {/* Quick Restock Modal */}
      {restockTarget && (
        <div
          className="modal-backdrop"
          onClick={() => setRestockTarget(null)}
        >
          <form
            className="modal-card"
            style={{ maxWidth: 380 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleRestockSubmit}
          >
            <div className="modal-header">
              <h3 className="modal-title">Restock — {restockTarget.name}</h3>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                Current stock:{' '}
                <strong>
                  {restockTarget.stock} {restockTarget.unit}
                </strong>
                {formatPackBreakdown(restockTarget)
                  ? ` (${formatPackBreakdown(restockTarget)})`
                  : ''}
              </p>
              {restockTarget.packUnit &&
                restockTarget.unitsPerPack &&
                restockTarget.unitsPerPack > 1 && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        !restockByPack ? 'btn-primary' : ''
                      }`}
                      onClick={() => setRestockByPack(false)}
                    >
                      In {restockTarget.unit}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        restockByPack ? 'btn-primary' : ''
                      }`}
                      onClick={() => setRestockByPack(true)}
                    >
                      In {restockTarget.packUnit} (×{restockTarget.unitsPerPack}{' '}
                      {restockTarget.unit})
                    </button>
                  </div>
                )}
              <div>
                <label className="field-label">
                  Add Quantity (
                  {restockByPack && restockTarget.packUnit
                    ? restockTarget.packUnit
                    : restockTarget.unit}
                  )
                </label>
                <input
                  type="number"
                  step="any"
                  autoFocus
                  required
                  className="input tabular"
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                />
              </div>
              {restockByPack &&
                restockTarget.packUnit &&
                restockTarget.unitsPerPack &&
                restockTarget.unitsPerPack > 1 && (
                  <div style={{ fontSize: 12, color: 'var(--primary-ink)' }}>
                    Adds{' '}
                    <strong>
                      {roundMoney(
                        (Number(restockQty) || 0) * restockTarget.unitsPerPack,
                      )}{' '}
                      {restockTarget.unit}
                    </strong>{' '}
                    to stock.
                  </div>
                )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn"
                onClick={() => setRestockTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Update Stock
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
