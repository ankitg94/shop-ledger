import { Fragment, Suspense, lazy, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Calendar,
  ChevronDown,
  ChevronUp,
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
const InventoryCategoryCharts = lazy(() =>
  import('../components/InventoryCategoryCharts').then((m) => ({
    default: m.InventoryCategoryCharts,
  })),
);
import { MiniCalculator } from '../components/MiniCalculator';
import { useShop } from '../store/ShopContext';
import {
  computePackRateFromUnit,
  computeProfitMargin,
  computeUnitRateFromPack,
  computeUnitsPerGroupFromStock,
  formatBundleDivisionSummary,
  formatCurrency,
  formatPackBreakdown,
  getExpiryStatus,
  getProductRetailStockValue,
  getStockDivisionDisplay,
  getStockPackProgress,
  roundMoney,
  sortProducts,
} from '../store/shopLogic';
import type {
  ProductSortBy,
  ProfitMarginInfo,
  StockBarInfo,
} from '../store/shopLogic';
import { Product } from '../types/shop';

function formatPercentOnly(info: ProfitMarginInfo): string {
  if (info.percent === null) return 'Cost ₹0 (N/A)';
  if (info.status === 'profit') return `+${info.percent}%`;
  if (info.status === 'loss') return `-${Math.abs(info.percent)}%`;
  return '0%';
}

function getCategoryToneClass(category: string): string {
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return `inv-tone-${hash % 6}`;
}

type InventoryViewMode = 'horizontal' | 'vertical' | 'card';
type PackagingMode = 'single' | 'bundle' | 'pack';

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
const BUNDLE_UNIT_OPTIONS = [
  '',
  'bundle',
  'pack',
  'patti',
  'laddi',
  'box',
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
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpanded = (productId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [productId]: !prev[productId],
    }));
  };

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
  const [packagingMode, setPackagingMode] = useState<PackagingMode>('single');
  const [switchedWithSinglePrices, setSwitchedWithSinglePrices] =
    useState(false);
  const [form, setForm] = useState({
    name: '',
    sku: '',
    category: 'Groceries',
    subCategory: '',
    unit: 'pcs',
    bundleUnit: '',
    unitsPerBundle: '',
    bundlePrice: '',
    packUnit: '',
    unitsPerPack: '',
    bundlesPerPackDraft: '',
    costPrice: '',
    sellingPrice: '',
    wholesalePrice: '',
    stock: '',
    lowStockThreshold: '5',
    mfdDate: '',
    expiryDate: '',
  });
  const [bundleDraft, setBundleDraft] = useState({
    bundleCount: '',
    lotBuy: '',
    bundleBuy: '',
    lotRetail: '',
    lotWholesale: '',
    bundleWholesale: '',
  });
  const [packRateDraft, setPackRateDraft] = useState({
    packCount: '',
    cost: '',
    retail: '',
    wholesale: '',
  });

  // Quick restock modal
  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState('10');
  const [restockMode, setRestockMode] = useState<'unit' | 'bundle' | 'pack'>(
    'unit',
  );

  // Confirm once before Edit / Delete / Restock
  const [pendingAction, setPendingAction] = useState<
    | { type: 'edit'; product: Product }
    | { type: 'delete'; product: Product }
    | { type: 'restock'; product: Product }
    | { type: 'adjust_stock'; product: Product; delta: number }
    | null
  >(null);
  const [actionBusyLabel, setActionBusyLabel] = useState<string | null>(null);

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
      retailValue += getProductRetailStockValue(p);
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
    setPackagingMode('single');
    setSwitchedWithSinglePrices(false);
    setForm({
      name: '',
      sku: '',
      category:
        categoryFilter !== 'All'
          ? categoryFilter
          : existingCategories[0] || 'Groceries',
      subCategory: subCategoryFilter !== 'All' ? subCategoryFilter : '',
      unit: 'pcs',
      bundleUnit: '',
      unitsPerBundle: '',
      bundlePrice: '',
      packUnit: '',
      unitsPerPack: '',
      bundlesPerPackDraft: '',
      costPrice: '',
      sellingPrice: '',
      wholesalePrice: '',
      stock: '0',
      lowStockThreshold: '5',
      mfdDate: '',
      expiryDate: '',
    });
    setBundleDraft({
      bundleCount: '',
      lotBuy: '',
      bundleBuy: '',
      lotRetail: '',
      lotWholesale: '',
      bundleWholesale: '',
    });
    setPackRateDraft({ packCount: '', cost: '', retail: '', wholesale: '' });
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditing(product);
    setProductError(null);
    setMobileModalTab('form');
    setCalcAppliedNotice(null);
    setSwitchedWithSinglePrices(false);
    const hasBundle =
      Boolean(product.bundleUnit) &&
      typeof product.unitsPerBundle === 'number' &&
      product.unitsPerBundle > 1;
    const perBundle = hasBundle ? product.unitsPerBundle! : 0;
    const hasPack =
      Boolean(product.packUnit) &&
      typeof product.unitsPerPack === 'number' &&
      product.unitsPerPack > 1;
    const perPack = hasPack ? product.unitsPerPack! : 0;
    const mode: PackagingMode = hasBundle ? 'bundle' : hasPack ? 'pack' : 'single';
    setPackagingMode(mode);

    const bundlesPerPackNum =
      hasBundle && hasPack ? roundMoney(perPack / perBundle) : 0;
    const bundlesInStockNum =
      hasBundle && product.stock > 0 ? roundMoney(product.stock / perBundle) : 0;
    const lotBundlesNum =
      hasBundle && bundlesPerPackNum > 0
        ? bundlesPerPackNum
        : bundlesInStockNum;
    const lotUnitsNum =
      hasPack && perPack > 1
        ? perPack
        : hasBundle && lotBundlesNum > 0
          ? roundMoney(lotBundlesNum * perBundle)
          : 0;

    const initialBundlePrice = hasBundle
      ? product.bundlePrice !== undefined
        ? product.bundlePrice
        : computePackRateFromUnit(product.sellingPrice, perBundle)
      : 0;
    const unitWs = product.wholesalePrice;
    const packWs = hasPack
      ? product.wholesalePackPrice !== undefined
        ? product.wholesalePackPrice
        : unitWs !== undefined
          ? computePackRateFromUnit(unitWs, perPack)
          : undefined
      : undefined;

    setForm({
      name: product.name,
      sku: product.sku,
      category: product.category,
      subCategory: product.subCategory ?? '',
      unit: product.unit,
      bundleUnit: product.bundleUnit ?? '',
      unitsPerBundle: product.unitsPerBundle
        ? String(product.unitsPerBundle)
        : '',
      bundlePrice: hasBundle ? String(initialBundlePrice) : '',
      packUnit: product.packUnit ?? '',
      unitsPerPack: product.unitsPerPack ? String(product.unitsPerPack) : '',
      bundlesPerPackDraft: bundlesPerPackNum > 0 ? String(bundlesPerPackNum) : '',
      costPrice: String(product.costPrice),
      sellingPrice: String(product.sellingPrice),
      wholesalePrice: unitWs !== undefined ? String(unitWs) : '',
      stock: String(product.stock),
      lowStockThreshold: String(product.lowStockThreshold),
      mfdDate: product.mfdDate ?? '',
      expiryDate: product.expiryDate ?? '',
    });

    setBundleDraft({
      bundleCount: bundlesInStockNum > 0 ? String(bundlesInStockNum) : '',
      lotBuy:
        hasBundle && lotUnitsNum > 0
          ? String(computePackRateFromUnit(product.costPrice, lotUnitsNum))
          : '',
      bundleBuy: hasBundle
        ? String(computePackRateFromUnit(product.costPrice, perBundle))
        : '',
      lotRetail:
        hasBundle && lotBundlesNum > 0
          ? String(roundMoney(lotBundlesNum * initialBundlePrice))
          : '',
      lotWholesale:
        hasBundle && packWs !== undefined
          ? String(packWs)
          : hasBundle && lotUnitsNum > 0 && unitWs !== undefined
            ? String(computePackRateFromUnit(unitWs, lotUnitsNum))
            : '',
      bundleWholesale:
        hasBundle && unitWs !== undefined
          ? String(computePackRateFromUnit(unitWs, perBundle))
          : hasBundle && lotBundlesNum > 0 && packWs !== undefined
            ? String(roundMoney(packWs / lotBundlesNum))
            : '',
    });

    setPackRateDraft({
      packCount:
        hasPack && product.stock > 0
          ? String(roundMoney(product.stock / perPack))
          : '',
      cost: hasPack
        ? String(computePackRateFromUnit(product.costPrice, perPack))
        : '',
      retail: hasPack
        ? String(computePackRateFromUnit(product.sellingPrice, perPack))
        : '',
      wholesale: packWs !== undefined ? String(packWs) : '',
    });
    setModalOpen(true);
  };

  const getBundleLotMeta = (
    f = form,
    bDraft = bundleDraft,
    mode = packagingMode,
  ) => {
    const perBundle = Number(f.unitsPerBundle) || 0;
    const hasBundle = mode === 'bundle' && Boolean(f.bundleUnit) && perBundle > 1;
    const stockNum = Number(f.stock) || 0;
    const bundlesFromStock =
      hasBundle && stockNum > 0 ? roundMoney(stockNum / perBundle) : 0;
    const typedBundles = Number(bDraft.bundleCount) || 0;
    const bundlesInStock = bundlesFromStock > 0 ? bundlesFromStock : typedBundles;
    const perPack = Number(f.unitsPerPack) || 0;
    const hasOuterPack =
      mode === 'bundle' && Boolean(f.packUnit) && perPack > 1 && perBundle > 1;
    const bundlesPerPack = hasOuterPack
      ? Number(f.bundlesPerPackDraft) || roundMoney(perPack / perBundle)
      : 0;
    const lotBundles =
      hasOuterPack && bundlesPerPack > 0 ? bundlesPerPack : bundlesInStock;
    const lotUnits = hasOuterPack
      ? perPack
      : hasBundle && lotBundles > 0
        ? roundMoney(lotBundles * perBundle)
        : 0;
    const lotLabel = hasOuterPack
      ? `1 ${f.packUnit} (${lotBundles} ${f.bundleUnit})`
      : lotBundles > 0
        ? `${lotBundles} ${f.bundleUnit}`
        : '';
    return {
      perBundle,
      hasBundle,
      stockNum,
      bundlesInStock,
      perPack,
      hasOuterPack,
      bundlesPerPack,
      lotBundles,
      lotUnits,
      lotLabel,
    };
  };

  const syncBundleDraftFromUnitRates = (
    nextForm: typeof form,
    nextBundleDraft: typeof bundleDraft,
    mode: PackagingMode = packagingMode,
  ) => {
    const meta = getBundleLotMeta(nextForm, nextBundleDraft, mode);
    if (!meta.hasBundle) return nextBundleDraft;
    const cost = Number(nextForm.costPrice);
    const hasCost =
      nextForm.costPrice.trim() !== '' && Number.isFinite(cost) && cost >= 0;
    const ws = Number(nextForm.wholesalePrice);
    const hasWs =
      nextForm.wholesalePrice.trim() !== '' && Number.isFinite(ws) && ws >= 0;
    const bundleRetail =
      nextForm.bundlePrice.trim() !== ''
        ? Number(nextForm.bundlePrice) || 0
        : nextForm.sellingPrice.trim() !== ''
          ? computePackRateFromUnit(Number(nextForm.sellingPrice) || 0, meta.perBundle)
          : NaN;
    const hasRetail = Number.isFinite(bundleRetail) && (nextForm.bundlePrice.trim() !== '' || nextForm.sellingPrice.trim() !== '');
    return {
      ...nextBundleDraft,
      bundleCount:
        meta.stockNum > 0
          ? String(roundMoney(meta.stockNum / meta.perBundle))
          : nextBundleDraft.bundleCount,
      bundleBuy: hasCost
        ? String(computePackRateFromUnit(cost, meta.perBundle))
        : '',
      lotBuy:
        hasCost && meta.lotUnits > 0
          ? String(computePackRateFromUnit(cost, meta.lotUnits))
          : '',
      lotRetail:
        hasRetail && meta.lotBundles > 0
          ? String(roundMoney(bundleRetail * meta.lotBundles))
          : '',
      bundleWholesale: hasWs
        ? String(computePackRateFromUnit(ws, meta.perBundle))
        : '',
      lotWholesale:
        hasWs && meta.lotUnits > 0
          ? String(computePackRateFromUnit(ws, meta.lotUnits))
          : '',
    };
  };

  const switchPackagingMode = (nextMode: PackagingMode) => {
    if (nextMode === packagingMode) return;
    setPackagingMode(nextMode);
    if (nextMode === 'single') {
      setSwitchedWithSinglePrices(false);
      setForm((prev) => ({
        ...prev,
        bundleUnit: '',
        unitsPerBundle: '',
        bundlePrice: '',
        packUnit: '',
        unitsPerPack: '',
        bundlesPerPackDraft: '',
      }));
      setBundleDraft({
        bundleCount: '',
        lotBuy: '',
        bundleBuy: '',
        lotRetail: '',
        lotWholesale: '',
        bundleWholesale: '',
      });
      setPackRateDraft({ packCount: '', cost: '', retail: '', wholesale: '' });
      return;
    }

    if (nextMode === 'bundle') {
      const hadSinglePriceInputs =
        packagingMode === 'single' &&
        (form.costPrice.trim() !== '' ||
          form.sellingPrice.trim() !== '' ||
          form.wholesalePrice.trim() !== '');
      setSwitchedWithSinglePrices(hadSinglePriceInputs);

      const stockNum = Number(form.stock) || 0;
      const nextBundleUnit = form.bundleUnit || 'bundle';
      const existingPerBundle = Number(form.unitsPerBundle) || 0;
      const existingCount = Number(bundleDraft.bundleCount) || 0;
      const nextPerBundle =
        existingPerBundle > 1
          ? existingPerBundle
          : stockNum > 0 && existingCount > 0
            ? computeUnitsPerGroupFromStock(stockNum, existingCount)
            : 0;
      const nextCount =
        stockNum > 0 && nextPerBundle > 1
          ? String(roundMoney(stockNum / nextPerBundle))
          : bundleDraft.bundleCount;

      const nextForm = {
        ...form,
        bundleUnit: nextBundleUnit,
        unitsPerBundle: nextPerBundle > 1 ? String(nextPerBundle) : '',
        bundlePrice:
          nextPerBundle > 1 && form.sellingPrice.trim() !== ''
            ? String(
                computePackRateFromUnit(
                  Number(form.sellingPrice) || 0,
                  nextPerBundle,
                ),
              )
            : '',
      };
      setForm(nextForm);
      const nextDraftBase = { ...bundleDraft, bundleCount: nextCount };
      setBundleDraft(
        nextPerBundle > 1
          ? syncBundleDraftFromUnitRates(nextForm, nextDraftBase, 'bundle')
          : nextDraftBase,
      );
      return;
    }

    // nextMode === 'pack'
    setSwitchedWithSinglePrices(false);
    const stockNum = Number(form.stock) || 0;
    const nextPackUnit = form.packUnit || 'bori';
    const existingPerPack = Number(form.unitsPerPack) || 0;
    const nextPerPack = existingPerPack > 1 ? existingPerPack : 20;
    const nextPackCount =
      stockNum > 0 ? String(roundMoney(stockNum / nextPerPack)) : '';
    setForm((prev) => ({
      ...prev,
      bundleUnit: '',
      unitsPerBundle: '',
      bundlePrice: '',
      packUnit: nextPackUnit,
      unitsPerPack: String(nextPerPack),
      bundlesPerPackDraft: '',
    }));
    setPackRateDraft({
      packCount: nextPackCount,
      cost:
        form.costPrice.trim() !== ''
          ? String(
              computePackRateFromUnit(
                Number(form.costPrice) || 0,
                nextPerPack,
              ),
            )
          : '',
      retail:
        form.sellingPrice.trim() !== ''
          ? String(
              computePackRateFromUnit(
                Number(form.sellingPrice) || 0,
                nextPerPack,
              ),
            )
          : '',
      wholesale:
        form.wholesalePrice.trim() !== ''
          ? String(
              computePackRateFromUnit(
                Number(form.wholesalePrice) || 0,
                nextPerPack,
              ),
            )
          : '',
    });
  };

  const handleSplitSinglePricesAcrossBundleLot = () => {
    const meta = getBundleLotMeta();
    if (!meta.hasBundle || meta.lotBundles <= 0 || meta.lotUnits <= 0) return;
    setSwitchedWithSinglePrices(false);
    const lotBuyRaw = form.costPrice.trim();
    const lotRetailRaw = form.sellingPrice.trim();
    const lotWsRaw = form.wholesalePrice.trim();

    const lotBuyNum = Number(lotBuyRaw);
    const lotRetailNum = Number(lotRetailRaw);
    const lotWsNum = Number(lotWsRaw);

    const hasBuy = lotBuyRaw !== '' && Number.isFinite(lotBuyNum);
    const hasRetail = lotRetailRaw !== '' && Number.isFinite(lotRetailNum);
    const hasWs = lotWsRaw !== '' && Number.isFinite(lotWsNum);

    const nextCostUnit = hasBuy
      ? String(computeUnitRateFromPack(lotBuyNum, meta.lotUnits))
      : '';
    const nextBundleRetail = hasRetail
      ? String(roundMoney(lotRetailNum / meta.lotBundles))
      : '';
    const nextSellUnit = hasRetail
      ? String(computeUnitRateFromPack(lotRetailNum, meta.lotUnits))
      : '';
    const nextWsUnit = hasWs
      ? String(computeUnitRateFromPack(lotWsNum, meta.lotUnits))
      : '';

    setForm((prev) => ({
      ...prev,
      costPrice: nextCostUnit,
      bundlePrice: nextBundleRetail,
      sellingPrice: nextSellUnit,
      wholesalePrice: nextWsUnit,
    }));
    setBundleDraft((prev) => ({
      ...prev,
      lotBuy: hasBuy ? lotBuyRaw : '',
      bundleBuy: hasBuy ? String(roundMoney(lotBuyNum / meta.lotBundles)) : '',
      lotRetail: hasRetail ? lotRetailRaw : '',
      lotWholesale: hasWs ? lotWsRaw : '',
      bundleWholesale: hasWs
        ? String(roundMoney(lotWsNum / meta.lotBundles))
        : '',
    }));
  };

  const handleStockQtyChange = (rawStock: string) => {
    const stockNum = Number(rawStock) || 0;
    if (packagingMode === 'bundle') {
      const perBundle = Number(form.unitsPerBundle) || 0;
      const typedBundles = Number(bundleDraft.bundleCount) || 0;
      // If user already typed bundle count first when stock was 0, auto-divide now
      const resolvedPerBundle =
        perBundle > 1
          ? perBundle
          : stockNum > 0 && typedBundles > 0
            ? computeUnitsPerGroupFromStock(stockNum, typedBundles)
            : 0;
      const nextCount =
        stockNum > 0 && resolvedPerBundle > 1
          ? String(roundMoney(stockNum / resolvedPerBundle))
          : bundleDraft.bundleCount;
      const nextForm = {
        ...form,
        stock: rawStock,
        unitsPerBundle:
          resolvedPerBundle > 1 ? String(resolvedPerBundle) : form.unitsPerBundle,
      };
      setForm(nextForm);
      if (bundleDraft.lotBuy.trim() !== '' && nextCount && Number(nextCount) > 0 && !form.packUnit) {
        const lotUnits = roundMoney(Number(nextCount) * resolvedPerBundle);
        const lotBuyNum = Number(bundleDraft.lotBuy) || 0;
        const lotRetNum = Number(bundleDraft.lotRetail) || 0;
        const lotWsNum = Number(bundleDraft.lotWholesale) || 0;
        const bCount = Number(nextCount);
        setForm((prev) => ({
          ...prev,
          stock: rawStock,
          unitsPerBundle: resolvedPerBundle > 1 ? String(resolvedPerBundle) : prev.unitsPerBundle,
          ...(bundleDraft.lotBuy.trim() !== '' ? { costPrice: String(computeUnitRateFromPack(lotBuyNum, lotUnits)) } : {}),
          ...(bundleDraft.lotRetail.trim() !== ''
            ? {
                bundlePrice: String(roundMoney(lotRetNum / bCount)),
                sellingPrice: String(computeUnitRateFromPack(lotRetNum, lotUnits)),
              }
            : {}),
          ...(bundleDraft.lotWholesale.trim() !== '' ? { wholesalePrice: String(computeUnitRateFromPack(lotWsNum, lotUnits)) } : {}),
        }));
        setBundleDraft((prev) => ({
          ...prev,
          bundleCount: nextCount,
          ...(prev.lotBuy.trim() !== '' ? { bundleBuy: String(roundMoney(lotBuyNum / bCount)) } : {}),
          ...(prev.lotWholesale.trim() !== '' ? { bundleWholesale: String(roundMoney(lotWsNum / bCount)) } : {}),
        }));
      } else {
        setBundleDraft((prev) =>
          syncBundleDraftFromUnitRates(
            nextForm,
            { ...prev, bundleCount: nextCount },
            'bundle',
          ),
        );
      }
      return;
    }

    if (packagingMode === 'pack') {
      const perPack = Number(form.unitsPerPack) || 0;
      const typedPacks = Number(packRateDraft.packCount) || 0;
      const resolvedPerPack =
        perPack > 1
          ? perPack
          : stockNum > 0 && typedPacks > 0
            ? computeUnitsPerGroupFromStock(stockNum, typedPacks)
            : 0;
      setForm((prev) => ({
        ...prev,
        stock: rawStock,
        unitsPerPack:
          resolvedPerPack > 1 ? String(resolvedPerPack) : prev.unitsPerPack,
      }));
      setPackRateDraft((prev) => ({
        ...prev,
        packCount:
          stockNum > 0 && resolvedPerPack > 1
            ? String(roundMoney(stockNum / resolvedPerPack))
            : prev.packCount,
      }));
      return;
    }

    setForm((prev) => ({ ...prev, stock: rawStock }));
  };

  const handleBundleCountChange = (rawCount: string) => {
    const countNum = Number(rawCount) || 0;
    const stockNum = Number(form.stock) || 0;
    const currentPerBundle = Number(form.unitsPerBundle) || 0;
    // Divide total stock by bundle count when stock > 0
    const nextPerBundle =
      stockNum > 0 && countNum > 0
        ? computeUnitsPerGroupFromStock(stockNum, countNum)
        : currentPerBundle;

    const nextForm = {
      ...form,
      unitsPerBundle:
        nextPerBundle > 0 ? String(nextPerBundle) : form.unitsPerBundle,
      ...(form.packUnit && nextPerBundle > 0 && countNum > 0
        ? {
            bundlesPerPackDraft: form.bundlesPerPackDraft || rawCount,
            unitsPerPack: String(
              roundMoney(
                (Number(form.bundlesPerPackDraft || rawCount) || 0) *
                  nextPerBundle,
              ),
            ),
          }
        : {}),
    };

    const meta = getBundleLotMeta(
      nextForm,
      { ...bundleDraft, bundleCount: rawCount },
      'bundle',
    );
    const updatedForm = { ...nextForm };
    const updatedDraft = { ...bundleDraft, bundleCount: rawCount };

    if (meta.lotBundles > 0 && meta.lotUnits > 0 && meta.perBundle > 1) {
      if (bundleDraft.lotBuy.trim() !== '') {
        const lotBuy = Number(bundleDraft.lotBuy) || 0;
        updatedDraft.bundleBuy = String(roundMoney(lotBuy / meta.lotBundles));
        updatedForm.costPrice = String(
          computeUnitRateFromPack(lotBuy, meta.lotUnits),
        );
      } else if (nextForm.costPrice.trim() !== '') {
        const c = Number(nextForm.costPrice) || 0;
        updatedDraft.bundleBuy = String(
          computePackRateFromUnit(c, meta.perBundle),
        );
        updatedDraft.lotBuy = String(computePackRateFromUnit(c, meta.lotUnits));
      }

      if (bundleDraft.lotRetail.trim() !== '') {
        const lotRet = Number(bundleDraft.lotRetail) || 0;
        const bRet = roundMoney(lotRet / meta.lotBundles);
        updatedForm.bundlePrice = String(bRet);
        updatedForm.sellingPrice = String(
          computeUnitRateFromPack(lotRet, meta.lotUnits),
        );
      } else if (nextForm.bundlePrice.trim() !== '') {
        const bRet = Number(nextForm.bundlePrice) || 0;
        updatedDraft.lotRetail = String(roundMoney(bRet * meta.lotBundles));
        updatedForm.sellingPrice = String(
          computeUnitRateFromPack(bRet, meta.perBundle),
        );
      }

      if (bundleDraft.lotWholesale.trim() !== '') {
        const lotWs = Number(bundleDraft.lotWholesale) || 0;
        updatedDraft.bundleWholesale = String(
          roundMoney(lotWs / meta.lotBundles),
        );
        updatedForm.wholesalePrice = String(
          computeUnitRateFromPack(lotWs, meta.lotUnits),
        );
      }
    }

    setForm(updatedForm);
    setBundleDraft(updatedDraft);
  };

  const handleUnitsPerBundleChange = (rawPerBundle: string) => {
    const perBundle = Number(rawPerBundle) || 0;
    const stockNum = Number(form.stock) || 0;
    const bundles = Number(form.bundlesPerPackDraft) || 0;
    const nextPackUnits =
      form.packUnit && perBundle > 1 && bundles > 0
        ? String(roundMoney(bundles * perBundle))
        : form.unitsPerPack;
    const nextForm = {
      ...form,
      unitsPerBundle: rawPerBundle,
      unitsPerPack: form.packUnit ? nextPackUnits : form.unitsPerPack,
      sellingPrice:
        perBundle > 1 && form.bundlePrice.trim() !== ''
          ? String(
              computeUnitRateFromPack(
                Number(form.bundlePrice) || 0,
                perBundle,
              ),
            )
          : form.sellingPrice,
    };
    const meta = getBundleLotMeta(nextForm, bundleDraft, 'bundle');
    const updatedDraft = {
      ...bundleDraft,
      bundleCount:
        stockNum > 0 && perBundle > 0
          ? String(roundMoney(stockNum / perBundle))
          : bundleDraft.bundleCount,
    };
    if (perBundle > 1 && meta.lotUnits > 0 && meta.lotBundles > 0) {
      if (bundleDraft.lotBuy.trim() !== '') {
        updatedFormCostFromLot(nextForm, updatedDraft, meta.lotUnits, meta.lotBundles);
      } else if (bundleDraft.bundleBuy.trim() !== '') {
        nextForm.costPrice = String(
          computeUnitRateFromPack(Number(bundleDraft.bundleBuy) || 0, perBundle),
        );
      }
      if (bundleDraft.lotWholesale.trim() !== '') {
        nextForm.wholesalePrice = String(
          computeUnitRateFromPack(
            Number(bundleDraft.lotWholesale) || 0,
            meta.lotUnits,
          ),
        );
      } else if (bundleDraft.bundleWholesale.trim() !== '') {
        nextForm.wholesalePrice = String(
          computeUnitRateFromPack(
            Number(bundleDraft.bundleWholesale) || 0,
            perBundle,
          ),
        );
      }
    }
    setForm(nextForm);
    setBundleDraft(updatedDraft);
  };

  function updatedFormCostFromLot(
    f: typeof form,
    d: typeof bundleDraft,
    lotUnits: number,
    lotBundles: number,
  ) {
    const lotBuy = Number(d.lotBuy) || 0;
    d.bundleBuy = String(roundMoney(lotBuy / lotBundles));
    f.costPrice = String(computeUnitRateFromPack(lotBuy, lotUnits));
  }

  const handleBundleLotBuyChange = (raw: string) => {
    setSwitchedWithSinglePrices(false);
    const meta = getBundleLotMeta();
    const parsed = Number(raw);
    if (raw.trim() === '') {
      setBundleDraft((prev) => ({ ...prev, lotBuy: '', bundleBuy: '' }));
      setForm((prev) => ({ ...prev, costPrice: '' }));
      return;
    }
    if (!Number.isFinite(parsed) || meta.lotBundles <= 0 || meta.lotUnits <= 0) {
      setBundleDraft((prev) => ({ ...prev, lotBuy: raw }));
      return;
    }
    setBundleDraft((prev) => ({
      ...prev,
      lotBuy: raw,
      bundleBuy: String(roundMoney(parsed / meta.lotBundles)),
    }));
    setForm((prev) => ({
      ...prev,
      costPrice: String(computeUnitRateFromPack(parsed, meta.lotUnits)),
    }));
  };

  const handleBundleBuyChange = (raw: string) => {
    setSwitchedWithSinglePrices(false);
    const meta = getBundleLotMeta();
    const parsed = Number(raw);
    if (raw.trim() === '') {
      setBundleDraft((prev) => ({ ...prev, bundleBuy: '', lotBuy: '' }));
      setForm((prev) => ({ ...prev, costPrice: '' }));
      return;
    }
    if (!Number.isFinite(parsed) || meta.perBundle <= 1) {
      setBundleDraft((prev) => ({ ...prev, bundleBuy: raw }));
      return;
    }
    setBundleDraft((prev) => ({
      ...prev,
      bundleBuy: raw,
      lotBuy:
        meta.lotBundles > 0
          ? String(roundMoney(parsed * meta.lotBundles))
          : '',
    }));
    setForm((prev) => ({
      ...prev,
      costPrice: String(computeUnitRateFromPack(parsed, meta.perBundle)),
    }));
  };

  const handleBundleLotRetailChange = (raw: string) => {
    setSwitchedWithSinglePrices(false);
    const meta = getBundleLotMeta();
    const parsed = Number(raw);
    if (raw.trim() === '') {
      setBundleDraft((prev) => ({ ...prev, lotRetail: '' }));
      setForm((prev) => ({ ...prev, bundlePrice: '', sellingPrice: '' }));
      return;
    }
    if (!Number.isFinite(parsed) || meta.lotBundles <= 0 || meta.lotUnits <= 0) {
      setBundleDraft((prev) => ({ ...prev, lotRetail: raw }));
      return;
    }
    setBundleDraft((prev) => ({ ...prev, lotRetail: raw }));
    setForm((prev) => ({
      ...prev,
      bundlePrice: String(roundMoney(parsed / meta.lotBundles)),
      sellingPrice: String(computeUnitRateFromPack(parsed, meta.lotUnits)),
    }));
  };

  const handleBundlePriceChange = (raw: string) => {
    setSwitchedWithSinglePrices(false);
    const meta = getBundleLotMeta();
    const parsed = Number(raw);
    const derivedUnit =
      meta.perBundle > 1 && raw.trim() !== '' && Number.isFinite(parsed)
        ? String(computeUnitRateFromPack(parsed, meta.perBundle))
        : raw.trim() === ''
          ? ''
          : form.sellingPrice;
    setForm((prev) => ({
      ...prev,
      bundlePrice: raw,
      sellingPrice: derivedUnit,
    }));
    setBundleDraft((prev) => ({
      ...prev,
      lotRetail:
        meta.lotBundles > 0 && raw.trim() !== '' && Number.isFinite(parsed)
          ? String(roundMoney(parsed * meta.lotBundles))
          : raw.trim() === ''
            ? ''
            : prev.lotRetail,
    }));
  };

  const handleBundleLotWholesaleChange = (raw: string) => {
    setSwitchedWithSinglePrices(false);
    const meta = getBundleLotMeta();
    const parsed = Number(raw);
    if (raw.trim() === '') {
      setBundleDraft((prev) => ({
        ...prev,
        lotWholesale: '',
        bundleWholesale: '',
      }));
      setForm((prev) => ({ ...prev, wholesalePrice: '' }));
      return;
    }
    if (!Number.isFinite(parsed) || meta.lotBundles <= 0 || meta.lotUnits <= 0) {
      setBundleDraft((prev) => ({ ...prev, lotWholesale: raw }));
      return;
    }
    setBundleDraft((prev) => ({
      ...prev,
      lotWholesale: raw,
      bundleWholesale: String(roundMoney(parsed / meta.lotBundles)),
    }));
    setForm((prev) => ({
      ...prev,
      wholesalePrice: String(computeUnitRateFromPack(parsed, meta.lotUnits)),
    }));
  };

  const handleBundleWholesaleChange = (raw: string) => {
    setSwitchedWithSinglePrices(false);
    const meta = getBundleLotMeta();
    const parsed = Number(raw);
    if (raw.trim() === '') {
      setBundleDraft((prev) => ({
        ...prev,
        bundleWholesale: '',
        lotWholesale: '',
      }));
      setForm((prev) => ({ ...prev, wholesalePrice: '' }));
      return;
    }
    if (!Number.isFinite(parsed) || meta.perBundle <= 1) {
      setBundleDraft((prev) => ({ ...prev, bundleWholesale: raw }));
      return;
    }
    setBundleDraft((prev) => ({
      ...prev,
      bundleWholesale: raw,
      lotWholesale:
        meta.lotBundles > 0
          ? String(roundMoney(parsed * meta.lotBundles))
          : '',
    }));
    setForm((prev) => ({
      ...prev,
      wholesalePrice: String(computeUnitRateFromPack(parsed, meta.perBundle)),
    }));
  };

  const handleUnitPriceChange = (
    field: 'costPrice' | 'sellingPrice' | 'wholesalePrice',
    raw: string,
  ) => {
    setSwitchedWithSinglePrices(false);
    const nextForm = { ...form, [field]: raw };
    if (field === 'sellingPrice') {
      const perBundle = Number(form.unitsPerBundle) || 0;
      if (packagingMode === 'bundle' && form.bundleUnit && perBundle > 1) {
        nextForm.bundlePrice =
          raw.trim() !== '' && Number.isFinite(Number(raw))
            ? String(computePackRateFromUnit(Number(raw), perBundle))
            : '';
      }
    }
    setForm(nextForm);

    if (packagingMode === 'bundle') {
      setBundleDraft((prev) =>
        syncBundleDraftFromUnitRates(nextForm, prev, 'bundle'),
      );
      return;
    }

    if (packagingMode === 'pack') {
      const perPack = Number(form.unitsPerPack) || 0;
      const draftKey =
        field === 'costPrice'
          ? 'cost'
          : field === 'sellingPrice'
            ? 'retail'
            : 'wholesale';
      setPackRateDraft((prev) => ({
        ...prev,
        [draftKey]:
          perPack > 1 && raw.trim() !== '' && Number.isFinite(Number(raw))
            ? String(computePackRateFromUnit(Number(raw), perPack))
            : '',
      }));
    }
  };

  const handlePackCountChange = (rawCount: string) => {
    const countNum = Number(rawCount) || 0;
    const stockNum = Number(form.stock) || 0;
    const nextPerPack =
      stockNum > 0 && countNum > 0
        ? computeUnitsPerGroupFromStock(stockNum, countNum)
        : Number(form.unitsPerPack) || 0;
    setPackRateDraft((prev) => ({ ...prev, packCount: rawCount }));
    if (nextPerPack > 1) {
      handleUnitsPerPackChange(String(nextPerPack));
    }
  };

  const handlePackRateChange = (
    field: 'cost' | 'retail' | 'wholesale',
    raw: string,
  ) => {
    setPackRateDraft((prev) => ({ ...prev, [field]: raw }));
    const perPack = Number(form.unitsPerPack) || 0;
    if (perPack <= 1) return;
    const unitField =
      field === 'cost'
        ? 'costPrice'
        : field === 'retail'
          ? 'sellingPrice'
          : 'wholesalePrice';
    if (raw.trim() === '') {
      setForm((prev) => ({
        ...prev,
        [unitField]: '',
      }));
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const perUnit = computeUnitRateFromPack(parsed, perPack);
    setForm((prev) => ({
      ...prev,
      [unitField]: String(perUnit),
    }));
  };

  const handleUnitsPerPackChange = (raw: string, nextBundlesStr?: string) => {
    const perPack = Number(raw) || 0;
    const stockNum = Number(form.stock) || 0;
    const nextForm = {
      ...form,
      unitsPerPack: raw,
      bundlesPerPackDraft:
        nextBundlesStr !== undefined
          ? nextBundlesStr
          : form.bundlesPerPackDraft,
    };
    setForm(nextForm);
    if (packagingMode === 'bundle') {
      setBundleDraft((prev) =>
        syncBundleDraftFromUnitRates(nextForm, prev, 'bundle'),
      );
      return;
    }
    if (perPack <= 1) {
      setPackRateDraft((prev) => ({
        ...prev,
        cost: '',
        retail: '',
        wholesale: '',
      }));
      return;
    }
    setPackRateDraft((prev) => ({
      ...prev,
      packCount:
        stockNum > 0
          ? String(roundMoney(stockNum / perPack))
          : prev.packCount,
      cost:
        form.costPrice.trim() !== ''
          ? String(computePackRateFromUnit(Number(form.costPrice) || 0, perPack))
          : '',
      retail:
        form.sellingPrice.trim() !== ''
          ? String(
              computePackRateFromUnit(Number(form.sellingPrice) || 0, perPack),
            )
          : '',
      wholesale:
        form.wholesalePrice.trim() !== ''
          ? String(
              computePackRateFromUnit(
                Number(form.wholesalePrice) || 0,
                perPack,
              ),
            )
          : '',
    }));
  };

  const handleBundlesPerPackChange = (raw: string) => {
    const perBundle = Number(form.unitsPerBundle) || 0;
    const bundles = Number(raw) || 0;
    const nextUnitsPerPack =
      perBundle > 1 && bundles > 0 ? String(roundMoney(bundles * perBundle)) : '';
    handleUnitsPerPackChange(nextUnitsPerPack, raw);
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
    const perBundle = Number(form.unitsPerBundle) || 0;
    const perPack = Number(form.unitsPerPack) || 0;
    if (packagingMode === 'bundle' && perBundle <= 1) {
      setProductError(
        `Enter how many ${form.bundleUnit || 'bundle'}s or how many ${form.unit} per ${form.bundleUnit || 'bundle'} (must be > 1), or switch to Single (${form.unit}).`,
      );
      return;
    }
    if (packagingMode === 'pack' && perPack <= 1) {
      setProductError(
        `Enter how many ${form.unit} per ${form.packUnit || 'pack'} (must be > 1), or switch to Single (${form.unit}).`,
      );
      return;
    }
    setProductError(null);
    setSavingProduct(true);
    try {
      const hasBundle =
        packagingMode === 'bundle' && Boolean(form.bundleUnit) && perBundle > 1;
      const hasPack =
        packagingMode !== 'single' && Boolean(form.packUnit) && perPack > 1;

      const hasBundlePrice = hasBundle && form.bundlePrice.trim() !== '';
      const bundlePriceNum = hasBundlePrice
        ? Number(form.bundlePrice) || 0
        : undefined;

      const wsPackRaw =
        packagingMode === 'bundle'
          ? bundleDraft.lotWholesale
          : packagingMode === 'pack'
            ? packRateDraft.wholesale
            : '';
      const hasWsPack = hasPack && wsPackRaw.trim() !== '';
      const wsPackNum = hasWsPack ? Number(wsPackRaw) || 0 : undefined;

      const hasUnitWs = form.wholesalePrice.trim() !== '';
      const unitWsNum = hasUnitWs
        ? Number(form.wholesalePrice) || 0
        : hasWsPack
          ? computeUnitRateFromPack(wsPackNum!, perPack)
          : undefined;

      await addOrUpdateProduct({
        id: editing?.id,
        name: form.name,
        sku: form.sku,
        category: form.category,
        subCategory: form.subCategory || undefined,
        unit: form.unit,
        bundleUnit: hasBundle ? form.bundleUnit : undefined,
        unitsPerBundle: hasBundle ? perBundle : undefined,
        bundlePrice: bundlePriceNum,
        packUnit: hasPack ? form.packUnit : undefined,
        unitsPerPack: hasPack ? perPack : undefined,
        costPrice: Number(form.costPrice) || 0,
        sellingPrice: Number(form.sellingPrice) || 0,
        wholesalePackPrice: wsPackNum,
        wholesalePrice: unitWsNum,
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

  const openRestockModal = (p: Product) => {
    setRestockTarget(p);
    const hasPack = Boolean(
      p.packUnit && p.unitsPerPack && p.unitsPerPack > 1,
    );
    const hasBundle = Boolean(
      p.bundleUnit && p.unitsPerBundle && p.unitsPerBundle > 1,
    );
    setRestockMode(hasPack ? 'pack' : hasBundle ? 'bundle' : 'unit');
    setRestockQty(hasPack || hasBundle ? '1' : '10');
  };

  const confirmPendingAction = async () => {
    if (!pendingAction || actionBusyLabel) return;
    const action = pendingAction;
    setPendingAction(null);

    if (action.type === 'edit') {
      openEditModal(action.product);
      return;
    }
    if (action.type === 'restock') {
      openRestockModal(action.product);
      return;
    }
    if (action.type === 'delete') {
      setActionBusyLabel(`Deleting "${action.product.name}"...`);
      try {
        await deleteProduct(action.product.id);
      } finally {
        setActionBusyLabel(null);
      }
      return;
    }
    if (action.type === 'adjust_stock') {
      setActionBusyLabel(`Updating stock for "${action.product.name}"...`);
      try {
        await adjustProductStock(action.product.id, action.delta);
      } finally {
        setActionBusyLabel(null);
      }
    }
  };

  const handleRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget || actionBusyLabel) return;
    const rawQty = Number(restockQty) || 0;
    const multiplier =
      restockMode === 'pack' &&
      restockTarget.packUnit &&
      restockTarget.unitsPerPack &&
      restockTarget.unitsPerPack > 1
        ? restockTarget.unitsPerPack
        : restockMode === 'bundle' &&
            restockTarget.bundleUnit &&
            restockTarget.unitsPerBundle &&
            restockTarget.unitsPerBundle > 1
          ? restockTarget.unitsPerBundle
          : 1;
    const delta = roundMoney(rawQty * multiplier);
    if (delta !== 0) {
      setActionBusyLabel(`Updating stock for "${restockTarget.name}"...`);
      try {
        await adjustProductStock(restockTarget.id, delta);
      } finally {
        setActionBusyLabel(null);
      }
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

      {/* Category-wise Inventory Graphs & Charts */}
      <Suspense fallback={null}>
        <InventoryCategoryCharts
          products={state.products}
          currencySymbol={sym}
          activeCategory={categoryFilter}
          onSelectCategory={(cat) => {
            setCategoryFilter(cat);
            setSubCategoryFilter('All');
          }}
        />
      </Suspense>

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
                  className={`btn btn-sm ${stockFilter === key ? 'btn-primary' : ''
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
            const hasBundle =
              Boolean(p.bundleUnit) &&
              typeof p.unitsPerBundle === 'number' &&
              p.unitsPerBundle > 1;
            const retailStockVal =
              hasBundle && p.bundlePrice !== undefined
                ? roundMoney((positiveStock / p.unitsPerBundle!) * p.bundlePrice)
                : roundMoney(positiveStock * p.sellingPrice);
            const costStockVal = roundMoney(positiveStock * p.costPrice);
            const packInfo = formatPackBreakdown(p);
            const expiryInfo = getExpiryStatus(p.expiryDate);
            const toneClass = getCategoryToneClass(p.category || 'General');
            const stockBar = getStockPackProgress(p);
            const stockDiv = getStockDivisionDisplay(p);
            const isOut = p.stock <= 0;
            const isLow = !isOut && p.stock <= p.lowStockThreshold;
            return {
              retailMargin,
              wholesaleMargin,
              retailStockVal,
              costStockVal,
              packInfo,
              expiryInfo,
              toneClass,
              stockBar,
              stockDiv,
              isOut,
              isLow,
            };
          };

          const renderStockMeter = (
            stockBar: StockBarInfo,
            isOut: boolean,
            fullWidth = false,
            customLabel?: string,
          ) => {
            const fillColor = isOut
              ? 'var(--danger)'
              : stockBar.isBelowOnePack
                ? 'var(--warning)'
                : 'var(--success)';
            const label = customLabel || stockBar.label;
            return (
              <div
                className="inv-stock-meter-wrap"
                style={fullWidth ? { width: '100%' } : undefined}
                title={label}
              >
                <div
                  className="inv-stock-meter"
                  style={fullWidth ? { flex: 1, width: 'auto' } : undefined}
                  role="progressbar"
                  aria-valuenow={stockBar.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={label}
                >
                  <div
                    className="inv-stock-meter-fill"
                    style={{
                      width: `${stockBar.percent}%`,
                      background: fillColor,
                    }}
                  />
                </div>
                <span
                  className="inv-stock-meter-pct tabular"
                  style={{ color: fillColor }}
                >
                  {stockBar.percent}%
                </span>
              </div>
            );
          };

          const renderDatesBadges = (
            p: Product,
            expiryInfo: ReturnType<typeof getExpiryStatus>,
            inline = false,
          ) => {
            if (!p.mfdDate && !p.expiryDate) {
              return <span style={{ color: 'var(--text-muted)' }}>—</span>;
            }
            return (
              <div
                style={{
                  display: 'flex',
                  flexDirection: inline ? 'row' : 'column',
                  alignItems: inline ? 'center' : undefined,
                  gap: inline ? 6 : 4,
                  flexWrap: inline ? 'nowrap' : undefined,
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
                    className={`badge ${expiryInfo?.status === 'expired'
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

          const renderActions = (
            p: Product,
            opts: { isExpanded: boolean; showEditLabel?: boolean } = {
              isExpanded: false,
            },
          ) => {
            const { isExpanded, showEditLabel = false } = opts;
            return (
              <div
                className="inv-action-group"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{
                    padding: '4px 6px',
                    color: isExpanded ? 'var(--primary-ink)' : undefined,
                  }}
                  aria-expanded={isExpanded}
                  title={isExpanded ? 'Collapse details' : 'Expand details'}
                  onClick={() => toggleExpanded(p.id)}
                >
                  {isExpanded ? (
                    <ChevronUp size={14} />
                  ) : (
                    <ChevronDown size={14} />
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '4px 6px' }}
                  onClick={() =>
                    setPendingAction({ type: 'edit', product: p })
                  }
                  title="Edit product"
                >
                  <Edit3 size={13} />
                  {showEditLabel && <span>Edit</span>}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '4px 6px', color: 'var(--danger)' }}
                  title="Delete product"
                  onClick={() =>
                    setPendingAction({ type: 'delete', product: p })
                  }
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          };

          const renderExpandedPanel = (
            p: Product,
            d: ReturnType<typeof getDetails>,
            includeStockControls = false,
          ) => (
            <div className="inv-more-panel">
              <div className="inv-more-grid tabular">
                <div className="inv-more-item">
                  <span className="inv-more-label">Sub-Category & SKU</span>
                  <div className="inv-more-val">
                    {p.subCategory || '—'}
                    {p.sku ? ` · SKU: ${p.sku}` : ''}
                  </div>
                  <div className="inv-inline-meta">
                    Updated:{' '}
                    {p.updatedAt
                      ? new Date(p.updatedAt).toLocaleDateString()
                      : '—'}
                  </div>
                </div>

                <div className="inv-more-item">
                  <span className="inv-more-label">
                    Retail &amp; Cost (Per {p.bundleUnit || p.unit})
                  </span>
                  <div className="inv-more-val">
                    {p.bundleUnit && p.unitsPerBundle && p.unitsPerBundle > 1 ? (
                      <>
                        Retail:{' '}
                        {formatCurrency(
                          p.bundlePrice ??
                            computePackRateFromUnit(
                              p.sellingPrice,
                              p.unitsPerBundle,
                            ),
                          sym,
                        )}
                        /{p.bundleUnit}{' '}
                        <span className="inv-inline-meta">
                          ({formatCurrency(p.sellingPrice, sym)}/{p.unit})
                        </span>
                      </>
                    ) : (
                      <>
                        Retail: {formatCurrency(p.sellingPrice, sym)}/{p.unit}
                      </>
                    )}
                  </div>
                  <div className="inv-inline-meta">
                    Cost: {formatCurrency(p.costPrice, sym)}/{p.unit}
                    {p.bundleUnit && p.unitsPerBundle && p.unitsPerBundle > 1
                      ? ` · ${formatCurrency(computePackRateFromUnit(p.costPrice, p.unitsPerBundle), sym)}/${p.bundleUnit}`
                      : ''}
                  </div>
                </div>

                {(() => {
                  const hasBundle =
                    Boolean(p.bundleUnit) &&
                    typeof p.unitsPerBundle === 'number' &&
                    p.unitsPerBundle > 1;
                  const hasPack =
                    Boolean(p.packUnit) &&
                    typeof p.unitsPerPack === 'number' &&
                    p.unitsPerPack > 1;
                  const packWsPrice = hasPack
                    ? (p.wholesalePackPrice ??
                      (p.wholesalePrice !== undefined
                        ? computePackRateFromUnit(
                          p.wholesalePrice,
                          p.unitsPerPack!,
                        )
                        : undefined))
                    : p.wholesalePrice;
                  const packCost = hasPack
                    ? computePackRateFromUnit(p.costPrice, p.unitsPerPack!)
                    : p.costPrice;
                  const wsMargin =
                    packWsPrice !== undefined
                      ? computeProfitMargin(packCost, packWsPrice)
                      : null;
                  const retailDisplayMargin = hasBundle
                    ? computeProfitMargin(
                        computePackRateFromUnit(p.costPrice, p.unitsPerBundle!),
                        p.bundlePrice ??
                          computePackRateFromUnit(
                            p.sellingPrice,
                            p.unitsPerBundle!,
                          ),
                      )
                    : d.retailMargin;

                  return (
                    <>
                      <div className="inv-more-item">
                        <span
                          className="inv-more-label"
                          style={{
                            color: hasPack ? 'var(--primary-ink)' : undefined,
                          }}
                        >
                          Wholesale (Per {hasPack ? p.packUnit : p.unit})
                        </span>
                        <div className="inv-more-val">
                          {packWsPrice !== undefined
                            ? `${formatCurrency(packWsPrice, sym)}/${hasPack ? p.packUnit : p.unit}`
                            : 'Not set'}
                        </div>
                        {hasPack && (
                          <div className="inv-inline-meta">
                            Cost/{p.packUnit}: {formatCurrency(packCost, sym)}
                          </div>
                        )}
                      </div>

                      <div className="inv-more-item">
                        <span className="inv-more-label">Margin % (+ / -)</span>
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 5,
                            marginTop: 2,
                          }}
                        >
                          <div>
                            <span
                              className="inv-inline-meta"
                              style={{ marginRight: 6 }}
                            >
                              Retail ({hasBundle ? p.bundleUnit : p.unit}):
                            </span>
                            <span
                              className={`badge ${retailDisplayMargin.status === 'loss'
                                  ? 'badge-danger'
                                  : retailDisplayMargin.status === 'profit'
                                    ? 'badge-success'
                                    : 'badge-neutral'
                                }`}
                            >
                              {formatPercentOnly(retailDisplayMargin)}
                            </span>
                          </div>
                          {wsMargin && (
                            <div>
                              <span
                                className="inv-inline-meta"
                                style={{ marginRight: 6 }}
                              >
                                Wholesale ({hasPack ? p.packUnit : p.unit}):
                              </span>
                              <span
                                className={`badge ${wsMargin.status === 'loss'
                                    ? 'badge-danger'
                                    : wsMargin.status === 'profit'
                                      ? 'badge-success'
                                      : 'badge-neutral'
                                  }`}
                              >
                                {formatPercentOnly(wsMargin)}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()}

                <div className="inv-more-item">
                  <span className="inv-more-label">Stock Value & Pack</span>
                  <div className="inv-more-val">
                    {formatCurrency(d.retailStockVal, sym)} retail
                  </div>
                  <div className="inv-inline-meta">
                    Cost: {formatCurrency(d.costStockVal, sym)} · Alert &le;{' '}
                    {p.lowStockThreshold} {p.unit}
                  </div>
                  {p.bundleUnit && p.unitsPerBundle && p.unitsPerBundle > 1 && (
                    <div className="inv-inline-meta">
                      1 {p.bundleUnit} = {p.unitsPerBundle} {p.unit}
                    </div>
                  )}
                  {p.packUnit && p.unitsPerPack && p.unitsPerPack > 1 && (
                    <div className="inv-inline-meta">
                      1 {p.packUnit} ={' '}
                      {p.bundleUnit && p.unitsPerBundle && p.unitsPerBundle > 1
                        ? `${roundMoney(p.unitsPerPack / p.unitsPerBundle)} ${p.bundleUnit} × ${p.unitsPerBundle} ${p.unit} = ${p.unitsPerPack} ${p.unit}`
                        : `${p.unitsPerPack} ${p.unit}`}
                      {d.packInfo ? ` (${d.packInfo})` : ''}
                    </div>
                  )}
                  {d.stockDiv && (
                    <div className="inv-inline-meta">
                      Division: <strong>{d.stockDiv.summaryText}</strong>
                    </div>
                  )}
                  <div style={{ marginTop: 4 }}>
                    {renderStockMeter(
                      d.stockBar,
                      d.isOut,
                      true,
                      d.stockDiv?.summaryText,
                    )}
                  </div>
                </div>

                <div className="inv-more-item">
                  <span className="inv-more-label">MFD & Expiry Date</span>
                  <div style={{ marginTop: 2 }}>
                    {renderDatesBadges(p, d.expiryInfo, true)}
                  </div>
                </div>
              </div>

              {includeStockControls && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                    paddingTop: 4,
                  }}
                >
                  <span className="inv-inline-meta">Quick stock update</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '4px 8px' }}
                      onClick={() =>
                        setPendingAction({
                          type: 'adjust_stock',
                          product: p,
                          delta: -1,
                        })
                      }
                    >
                      <Minus size={12} />1
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '4px 8px' }}
                      onClick={() =>
                        setPendingAction({
                          type: 'adjust_stock',
                          product: p,
                          delta: 1,
                        })
                      }
                    >
                      <Plus size={12} />1
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        setPendingAction({ type: 'restock', product: p })
                      }
                    >
                      Restock
                    </button>
                  </div>
                </div>
              )}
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
                      <th className="num">Prices</th>
                      <th className="num">Stock</th>
                      <th className="num">Stock Value</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.map((p) => {
                      const d = getDetails(p);
                      const isExpanded = Boolean(expandedIds[p.id]);
                      return (
                        <Fragment key={p.id}>
                          <tr
                            className={`inv-clickable-row ${
                              d.isOut
                                ? 'inv-row-out'
                                : d.isLow
                                  ? 'inv-row-low'
                                  : ''
                            }`}
                            onClick={() => toggleExpanded(p.id)}
                          >
                            <td>
                              <div className="inv-product-cell">
                                <div
                                  className={`inv-avatar ${d.toneClass}`}
                                  style={{ width: 26, height: 26, fontSize: 11.5 }}
                                  aria-hidden="true"
                                >
                                  {(p.name.trim()[0] || 'P').toUpperCase()}
                                </div>
                                <span
                                  style={{
                                    fontWeight: 650,
                                    color: 'var(--text)',
                                  }}
                                >
                                  {p.name}
                                </span>
                              </div>
                            </td>
                            <td>
                              <span className={`inv-cat-pill ${d.toneClass}`}>
                                {p.category}
                              </span>
                            </td>
                            <td className="num tabular">
                              <strong style={{ fontSize: 13 }}>
                                {p.bundleUnit &&
                                p.unitsPerBundle &&
                                p.unitsPerBundle > 1
                                  ? `${formatCurrency(p.bundlePrice ?? computePackRateFromUnit(p.sellingPrice, p.unitsPerBundle), sym)}/${p.bundleUnit}`
                                  : formatCurrency(p.sellingPrice, sym)}
                              </strong>
                            </td>
                            <td className="num">
                              <div
                                className="inv-inline-pair"
                                style={{ justifyContent: 'flex-end' }}
                              >
                                <span
                                  className={`badge tabular ${d.isOut
                                      ? 'badge-danger'
                                      : d.isLow
                                        ? 'badge-warning'
                                        : 'badge-success'
                                    }`}
                                >
                                  {(d.isOut || d.isLow) && (
                                    <AlertTriangle size={11} />
                                  )}
                                  {d.stockDiv
                                    ? d.stockDiv.badgeText
                                    : `${p.stock} ${p.unit}`}
                                </span>
                                {renderStockMeter(
                                  d.stockBar,
                                  d.isOut,
                                  false,
                                  d.stockDiv?.summaryText,
                                )}
                              </div>
                            </td>
                            <td className="num tabular">
                              <strong style={{ fontSize: 13 }}>
                                {formatCurrency(d.retailStockVal, sym)}
                              </strong>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              {renderActions(p, {
                                isExpanded,
                                showEditLabel: false,
                              })}
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr className="inv-expand-row">
                              <td colSpan={6}>
                                {renderExpandedPanel(p, d, false)}
                              </td>
                            </tr>
                          )}
                        </Fragment>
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
                  const isExpanded = Boolean(expandedIds[p.id]);
                  return (
                    <div
                      key={p.id}
                      className={`inv-vertical-card inv-clickable-row ${d.isOut ? 'out' : d.isLow ? 'low' : ''}`}
                      onClick={() => toggleExpanded(p.id)}
                    >
                      <div className="inv-vertical-header">
                        <div className="inv-product-cell" style={{ flex: 1 }}>
                          <div
                            className={`inv-avatar ${d.toneClass}`}
                            aria-hidden="true"
                          >
                            {(p.name.trim()[0] || 'P').toUpperCase()}
                          </div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            {p.name}
                          </div>
                        </div>
                        <span
                          className={`badge tabular ${d.isOut
                              ? 'badge-danger'
                              : d.isLow
                                ? 'badge-warning'
                                : 'badge-success'
                            }`}
                        >
                          {(d.isOut || d.isLow) && <AlertTriangle size={11} />}
                          {d.stockDiv
                            ? d.stockDiv.badgeText
                            : `${p.stock} ${p.unit}`}
                        </span>
                      </div>

                      <table className="inv-vertical-table">
                        <tbody>
                          <tr>
                            <th>Category</th>
                            <td>
                              <span className={`inv-cat-pill ${d.toneClass}`}>
                                {p.category}
                              </span>
                            </td>
                          </tr>
                          <tr>
                            <th>Prices</th>
                            <td className="tabular">
                              <strong>
                                {p.bundleUnit &&
                                p.unitsPerBundle &&
                                p.unitsPerBundle > 1
                                  ? `${formatCurrency(p.bundlePrice ?? computePackRateFromUnit(p.sellingPrice, p.unitsPerBundle), sym)}/${p.bundleUnit}`
                                  : formatCurrency(p.sellingPrice, sym)}
                              </strong>
                            </td>
                          </tr>
                          <tr>
                            <th>Stock</th>
                            <td className="tabular">
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                  flexWrap: 'wrap',
                                }}
                              >
                                <strong>
                                  {d.stockDiv
                                    ? d.stockDiv.badgeText
                                    : `${p.stock} ${p.unit}`}
                                </strong>
                                {renderStockMeter(
                                  d.stockBar,
                                  d.isOut,
                                  false,
                                  d.stockDiv?.summaryText,
                                )}
                              </div>
                            </td>
                          </tr>
                          <tr>
                            <th>Stock Value</th>
                            <td className="tabular">
                              <strong>
                                {formatCurrency(d.retailStockVal, sym)}
                              </strong>
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      {isExpanded && (
                        <div
                          style={{ padding: '10px 12px' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {renderExpandedPanel(p, d, true)}
                        </div>
                      )}

                      <div className="inv-vertical-footer">
                        <span
                          style={{ fontSize: 11.5, color: 'var(--text-muted)' }}
                        >
                          {isExpanded ? 'Tap to collapse' : 'Tap row for details'}
                        </span>
                        {renderActions(p, { isExpanded, showEditLabel: true })}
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
                const isExpanded = Boolean(expandedIds[p.id]);
                return (
                  <div
                    key={p.id}
                    className={`inv-mobile-card inv-clickable-row ${d.isOut ? 'out' : d.isLow ? 'low' : ''}`}
                    onClick={() => toggleExpanded(p.id)}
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
                          className={`inv-avatar ${d.toneClass}`}
                          aria-hidden="true"
                        >
                          {(p.name.trim()[0] || 'P').toUpperCase()}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            {p.name}
                          </div>
                          <div style={{ marginTop: 4 }}>
                            <span
                              className={`inv-cat-pill ${d.toneClass}`}
                              style={{
                                fontSize: 10.5,
                                padding: '2px 7px',
                              }}
                            >
                              {p.category}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span
                        className={`badge tabular ${d.isOut
                            ? 'badge-danger'
                            : d.isLow
                              ? 'badge-warning'
                              : 'badge-success'
                          }`}
                      >
                        {(d.isOut || d.isLow) && <AlertTriangle size={11} />}
                        {d.stockDiv
                          ? d.stockDiv.badgeText
                          : `${p.stock} ${p.unit}`}
                      </span>
                    </div>

                    <div
                      className="inv-mobile-metrics tabular"
                      style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}
                    >
                      <div>
                        <div
                          style={{ color: 'var(--text-muted)', fontSize: 11 }}
                        >
                          Prices
                        </div>
                        <strong style={{ fontSize: 13.5 }}>
                          {p.bundleUnit &&
                          p.unitsPerBundle &&
                          p.unitsPerBundle > 1
                            ? `${formatCurrency(p.bundlePrice ?? computePackRateFromUnit(p.sellingPrice, p.unitsPerBundle), sym)}/${p.bundleUnit}`
                            : formatCurrency(p.sellingPrice, sym)}
                        </strong>
                      </div>
                      <div style={{ textAlign: 'center' }}>
                        <div
                          style={{ color: 'var(--text-muted)', fontSize: 11 }}
                        >
                          Stock
                        </div>
                        <strong style={{ fontSize: 13.5 }}>
                          {d.stockDiv
                            ? d.stockDiv.badgeText
                            : `${p.stock} ${p.unit}`}
                        </strong>
                        <div style={{ marginTop: 3, display: 'flex', justifyContent: 'center' }}>
                          {renderStockMeter(
                            d.stockBar,
                            d.isOut,
                            false,
                            d.stockDiv?.summaryText,
                          )}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div
                          style={{ color: 'var(--text-muted)', fontSize: 11 }}
                        >
                          Stock Value
                        </div>
                        <strong style={{ fontSize: 13.5 }}>
                          {formatCurrency(d.retailStockVal, sym)}
                        </strong>
                      </div>
                    </div>

                    {isExpanded && (
                      <div onClick={(e) => e.stopPropagation()}>
                        {renderExpandedPanel(p, d, true)}
                      </div>
                    )}

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                      }}
                    >
                      {renderActions(p, { isExpanded, showEditLabel: true })}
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
                            className={`btn btn-sm ${form.category.trim().toLowerCase() ===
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
                            className={`btn btn-sm ${form.subCategory.trim().toLowerCase() ===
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
                      <label className="field-label">Total Stock Qty</label>
                      <input
                        type="number"
                        step="any"
                        className="input tabular"
                        value={form.stock}
                        onChange={(e) => handleStockQtyChange(e.target.value)}
                        placeholder="e.g. 2000"
                      />
                    </div>
                    <div>
                      <label className="field-label">Single Unit</label>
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

                  <div>
                    <label className="field-label">
                      Stock Division / Pricing Type
                    </label>
                    <div
                      className="inv-view-switcher"
                      role="group"
                      aria-label="Stock division mode"
                      style={{ width: '100%' }}
                    >
                      {(
                        [
                          { id: 'single', label: `Single (${form.unit})` },
                          { id: 'bundle', label: 'Bundle / Inner Pack' },
                          { id: 'pack', label: 'Bulk Pack (Bori / Peti)' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`inv-view-btn ${packagingMode === opt.id ? 'active' : ''}`}
                          style={{ flex: 1, justifyContent: 'center' }}
                          aria-pressed={packagingMode === opt.id}
                          onClick={() => switchPackagingMode(opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {packagingMode === 'bundle' && (() => {
                    const meta = getBundleLotMeta();
                    const divisionText = formatBundleDivisionSummary({
                      totalStock: meta.stockNum,
                      unitsPerBundle: meta.perBundle,
                      unitLabel: form.unit,
                      bundleLabel: form.bundleUnit || 'bundle',
                      packLabel: form.packUnit || undefined,
                      bundlesPerPack: meta.bundlesPerPack || undefined,
                    });
                    return (
                      <div className="inv-pack-rate-box" style={{ gap: 10 }}>
                        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                          <div>
                            <label
                              className="field-label"
                              style={{ color: 'var(--primary-ink)' }}
                            >
                              Bundle Unit
                            </label>
                            <select
                              className="select"
                              value={form.bundleUnit || 'bundle'}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  bundleUnit: e.target.value,
                                }))
                              }
                            >
                              {BUNDLE_UNIT_OPTIONS.filter(Boolean).map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label
                              className="field-label"
                              style={{ color: 'var(--primary-ink)' }}
                            >
                              No. of {form.bundleUnit || 'bundle'}s
                            </label>
                            <input
                              type="number"
                              min="1"
                              step="any"
                              className="input tabular"
                              value={bundleDraft.bundleCount}
                              onChange={(e) =>
                                handleBundleCountChange(e.target.value)
                              }
                              placeholder="e.g. 40"
                            />
                          </div>
                          <div>
                            <label
                              className="field-label"
                              style={{ color: 'var(--primary-ink)' }}
                            >
                              {form.unit} / {form.bundleUnit || 'bundle'}
                            </label>
                            <input
                              type="number"
                              min="1"
                              step="any"
                              className="input tabular"
                              value={form.unitsPerBundle}
                              onChange={(e) =>
                                handleUnitsPerBundleChange(e.target.value)
                              }
                              placeholder="Auto e.g. 50"
                            />
                          </div>
                        </div>

                        <div className="form-grid">
                          <div>
                            <label className="field-label">
                              Outer Bulk Pack (optional)
                            </label>
                            <select
                              className="select"
                              value={form.packUnit}
                              onChange={(e) => {
                                const nextPack = e.target.value;
                                const perBundle = Number(form.unitsPerBundle) || 0;
                                if (!nextPack) {
                                  const nextForm = {
                                    ...form,
                                    packUnit: '',
                                    unitsPerPack: '',
                                    bundlesPerPackDraft: '',
                                  };
                                  setForm(nextForm);
                                  setBundleDraft((prev) =>
                                    syncBundleDraftFromUnitRates(
                                      nextForm,
                                      prev,
                                      'bundle',
                                    ),
                                  );
                                  return;
                                }
                                const defaultBundles =
                                  form.bundlesPerPackDraft ||
                                  bundleDraft.bundleCount ||
                                  '40';
                                const nextUnits =
                                  perBundle > 1
                                    ? String(
                                        roundMoney(
                                          (Number(defaultBundles) || 0) *
                                            perBundle,
                                        ),
                                      )
                                    : '';
                                const nextForm = {
                                  ...form,
                                  packUnit: nextPack,
                                  bundlesPerPackDraft: defaultBundles,
                                  unitsPerPack: nextUnits,
                                };
                                setForm(nextForm);
                                setBundleDraft((prev) =>
                                  syncBundleDraftFromUnitRates(
                                    nextForm,
                                    prev,
                                    'bundle',
                                  ),
                                );
                              }}
                            >
                              {PACK_UNIT_OPTIONS.map((u) => (
                                <option key={u || 'none'} value={u}>
                                  {u || 'None (only bundles)'}
                                </option>
                              ))}
                            </select>
                          </div>
                          {form.packUnit && (
                            <div>
                              <label className="field-label">
                                {form.bundleUnit || 'bundle'} per {form.packUnit}
                              </label>
                              <input
                                type="number"
                                min="1"
                                step="any"
                                className="input tabular"
                                value={form.bundlesPerPackDraft}
                                onChange={(e) =>
                                  handleBundlesPerPackChange(e.target.value)
                                }
                                placeholder="e.g. 40"
                              />
                            </div>
                          )}
                        </div>

                        {divisionText && (
                          <div
                            className="tabular"
                            style={{
                              padding: '7px 10px',
                              borderRadius: 7,
                              background: 'var(--surface)',
                              border: '1px solid var(--border)',
                              fontSize: 12.5,
                              fontWeight: 700,
                              color: 'var(--primary-ink)',
                            }}
                          >
                            Total Division: {divisionText}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {packagingMode === 'pack' && (() => {
                    const stockNum = Number(form.stock) || 0;
                    const perPack = Number(form.unitsPerPack) || 0;
                    const packCount =
                      stockNum > 0 && perPack > 1
                        ? roundMoney(stockNum / perPack)
                        : Number(packRateDraft.packCount) || 0;
                    return (
                      <div className="inv-pack-rate-box" style={{ gap: 10 }}>
                        <div
                          className="form-grid"
                          style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}
                        >
                          <div>
                            <label
                              className="field-label"
                              style={{ color: 'var(--primary-ink)' }}
                            >
                              Bulk Pack Unit
                            </label>
                            <select
                              className="select"
                              value={form.packUnit || 'bori'}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  packUnit: e.target.value,
                                }))
                              }
                            >
                              {PACK_UNIT_OPTIONS.filter(Boolean).map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label
                              className="field-label"
                              style={{ color: 'var(--primary-ink)' }}
                            >
                              No. of {form.packUnit || 'pack'}s
                            </label>
                            <input
                              type="number"
                              min="1"
                              step="any"
                              className="input tabular"
                              value={packRateDraft.packCount}
                              onChange={(e) =>
                                handlePackCountChange(e.target.value)
                              }
                              placeholder="e.g. 5"
                            />
                          </div>
                          <div>
                            <label
                              className="field-label"
                              style={{ color: 'var(--primary-ink)' }}
                            >
                              {form.unit} / {form.packUnit || 'pack'}
                            </label>
                            <input
                              type="number"
                              min="1"
                              step="any"
                              className="input tabular"
                              value={form.unitsPerPack}
                              onChange={(e) =>
                                handleUnitsPerPackChange(e.target.value)
                              }
                              placeholder="e.g. 20"
                            />
                          </div>
                        </div>

                        {perPack > 1 && (() => {
                          const pUnit = form.packUnit || 'pack';
                          const divPreview = getStockDivisionDisplay({
                            id: 'preview',
                            name: 'preview',
                            sku: '',
                            category: 'General',
                            unit: form.unit,
                            packUnit: pUnit,
                            unitsPerPack: perPack,
                            costPrice: 0,
                            sellingPrice: 0,
                            stock: stockNum,
                            lowStockThreshold: 0,
                            updatedAt: '',
                          });
                          const barColor =
                            stockNum <= 0
                              ? 'var(--danger)'
                              : stockNum < perPack
                                ? 'var(--warning)'
                                : 'var(--success)';
                          return (
                            <div
                              className="tabular"
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                                padding: '8px 10px',
                                borderRadius: 7,
                                background: 'var(--surface)',
                                border: '1px solid var(--border)',
                                fontSize: 12.5,
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                  flexWrap: 'wrap',
                                  fontWeight: 700,
                                  color: 'var(--primary-ink)',
                                }}
                              >
                                <span>
                                  Stock Division:{' '}
                                  {stockNum > 0 && stockNum < perPack && divPreview
                                    ? `${divPreview.badgeText} (out of 1 ${pUnit})`
                                    : stockNum > 0
                                      ? `${packCount} ${pUnit} × ${perPack} ${form.unit} = ${stockNum} ${form.unit}`
                                      : `1 ${pUnit} = ${perPack} ${form.unit}`}
                                </span>
                                {divPreview && (
                                  <span style={{ color: barColor }}>
                                    {divPreview.percent}% / 100%
                                  </span>
                                )}
                              </div>
                              {divPreview && (
                                <>
                                  <div
                                    className="inv-stock-meter"
                                    style={{ width: '100%', height: 8 }}
                                    role="progressbar"
                                    aria-valuenow={divPreview.percent}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                  >
                                    <div
                                      className="inv-stock-meter-fill"
                                      style={{
                                        width: `${divPreview.percent}%`,
                                        background: barColor,
                                      }}
                                    />
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 11.5,
                                      color: 'var(--text-muted)',
                                    }}
                                  >
                                    {divPreview.summaryText}
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}

                  {packagingMode === 'single' && (() => {
                    const cost = Number(form.costPrice) || 0;
                    const retail = Number(form.sellingPrice) || 0;
                    const rInfo = computeProfitMargin(cost, retail);
                    const hasWs = form.wholesalePrice.trim() !== '';
                    const wsVal = hasWs ? Number(form.wholesalePrice) || 0 : null;
                    const wInfo =
                      wsVal !== null ? computeProfitMargin(cost, wsVal) : null;
                    return (
                      <>
                        <div className="form-grid">
                          <div>
                            <label className="field-label">
                              Buy / Cost Price / {form.unit} ({sym})
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              className="input tabular"
                              value={form.costPrice}
                              onChange={(e) =>
                                handleUnitPriceChange('costPrice', e.target.value)
                              }
                              placeholder="0"
                            />
                          </div>
                          <div>
                            <label className="field-label">
                              Retail Price / {form.unit} ({sym}) *
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              required
                              className="input tabular"
                              value={form.sellingPrice}
                              onChange={(e) =>
                                handleUnitPriceChange('sellingPrice', e.target.value)
                              }
                              placeholder="0"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="field-label">
                            Wholesale Price / {form.unit} ({sym}, optional)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            className="input tabular"
                            value={form.wholesalePrice}
                            onChange={(e) =>
                              handleUnitPriceChange(
                                'wholesalePrice',
                                e.target.value,
                              )
                            }
                            placeholder="Leave blank if none"
                          />
                        </div>

                        <div className="inv-profit-compare tabular">
                          <div className="inv-profit-col">
                            <span className="inv-more-label">
                              Retail (+ / -) % (Per {form.unit})
                            </span>
                            <div style={{ marginTop: 2 }}>
                              <span
                                className={`badge ${rInfo.status === 'loss'
                                    ? 'badge-danger'
                                    : rInfo.status === 'profit'
                                      ? 'badge-success'
                                      : 'badge-neutral'
                                  }`}
                              >
                                {formatPercentOnly(rInfo)}
                              </span>
                            </div>
                          </div>

                          <div className="inv-profit-col">
                            <span className="inv-more-label">
                              Wholesale (+ / -) % (Per {form.unit})
                            </span>
                            <div style={{ marginTop: 2 }}>
                              {wInfo ? (
                                <span
                                  className={`badge ${wInfo.status === 'loss'
                                      ? 'badge-danger'
                                      : wInfo.status === 'profit'
                                        ? 'badge-success'
                                        : 'badge-neutral'
                                    }`}
                                >
                                  {formatPercentOnly(wInfo)}
                                </span>
                              ) : (
                                <span className="inv-inline-meta">Not entered</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </>
                    );
                  })()}

                  {packagingMode === 'bundle' && (() => {
                    const meta = getBundleLotMeta();
                    const bUnit = form.bundleUnit || 'bundle';
                    const hasLot = meta.lotBundles > 0 && meta.perBundle > 1;
                    const cost = Number(form.costPrice) || 0;
                    const retail = Number(form.sellingPrice) || 0;
                    const bundleCost = meta.perBundle > 1
                      ? computePackRateFromUnit(cost, meta.perBundle)
                      : cost;
                    const bundleRetail =
                      form.bundlePrice.trim() !== ''
                        ? Number(form.bundlePrice) || 0
                        : meta.perBundle > 1
                          ? computePackRateFromUnit(retail, meta.perBundle)
                          : retail;
                    const rInfo = computeProfitMargin(bundleCost, bundleRetail);

                    const lotBuyNum =
                      bundleDraft.lotBuy.trim() !== ''
                        ? Number(bundleDraft.lotBuy) || 0
                        : meta.lotUnits > 0
                          ? computePackRateFromUnit(cost, meta.lotUnits)
                          : bundleCost;
                    const hasWs =
                      bundleDraft.lotWholesale.trim() !== '' ||
                      bundleDraft.bundleWholesale.trim() !== '' ||
                      form.wholesalePrice.trim() !== '';
                    const lotWsNum = hasWs
                      ? bundleDraft.lotWholesale.trim() !== ''
                        ? Number(bundleDraft.lotWholesale) || 0
                        : meta.lotUnits > 0
                          ? computePackRateFromUnit(
                              Number(form.wholesalePrice) || 0,
                              meta.lotUnits,
                            )
                          : Number(bundleDraft.bundleWholesale) || 0
                      : null;
                    const wInfo =
                      lotWsNum !== null
                        ? computeProfitMargin(lotBuyNum, lotWsNum)
                        : null;

                    return (
                      <>
                        {switchedWithSinglePrices && hasLot && (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              flexWrap: 'wrap',
                              padding: '7px 10px',
                              borderRadius: 7,
                              background: 'var(--primary-soft)',
                              border: '1px solid var(--border)',
                              fontSize: 12,
                            }}
                          >
                            <span>
                              Entered totals earlier? Divide across{' '}
                              <strong>{meta.lotLabel}</strong> automatically.
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={handleSplitSinglePricesAcrossBundleLot}
                            >
                              Auto-Divide by {meta.lotBundles}
                            </button>
                          </div>
                        )}

                        {hasLot ? (
                          <>
                            <div className="form-grid">
                              <div>
                                <label className="field-label">
                                  Total Buy — {meta.lotLabel} ({sym})
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="input tabular"
                                  value={bundleDraft.lotBuy}
                                  onChange={(e) =>
                                    handleBundleLotBuyChange(e.target.value)
                                  }
                                  placeholder="e.g. 900"
                                />
                              </div>
                              <div>
                                <label className="field-label">
                                  Buy / {bUnit} ({sym}, auto ÷ {meta.lotBundles})
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="input tabular"
                                  value={bundleDraft.bundleBuy}
                                  onChange={(e) =>
                                    handleBundleBuyChange(e.target.value)
                                  }
                                  placeholder="Auto"
                                />
                              </div>
                            </div>
                            <div
                              className="tabular"
                              style={{
                                marginTop: -6,
                                fontSize: 11.5,
                                color: 'var(--text-muted)',
                              }}
                            >
                              Auto Buy / {form.unit}:{' '}
                              <strong>
                                {formatCurrency(Number(form.costPrice) || 0, sym)}
                              </strong>
                            </div>

                            <div className="form-grid">
                              <div>
                                <label className="field-label">
                                  Total Retail — {meta.lotLabel} ({sym})
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="input tabular"
                                  value={bundleDraft.lotRetail}
                                  onChange={(e) =>
                                    handleBundleLotRetailChange(e.target.value)
                                  }
                                  placeholder="e.g. 1000"
                                />
                              </div>
                              <div>
                                <label className="field-label">
                                  Sell / {bUnit} ({sym}) *
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  required
                                  className="input tabular"
                                  value={form.bundlePrice}
                                  onChange={(e) =>
                                    handleBundlePriceChange(e.target.value)
                                  }
                                  placeholder="e.g. 25"
                                />
                              </div>
                            </div>
                            <div
                              className="tabular"
                              style={{
                                marginTop: -6,
                                fontSize: 11.5,
                                color: 'var(--text-muted)',
                              }}
                            >
                              Auto Sell / {form.unit}:{' '}
                              <strong>
                                {formatCurrency(
                                  Number(form.sellingPrice) || 0,
                                  sym,
                                )}
                              </strong>
                            </div>

                            <div className="form-grid">
                              <div>
                                <label className="field-label">
                                  Wholesale — {meta.lotLabel} ({sym}, optional)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="input tabular"
                                  value={bundleDraft.lotWholesale}
                                  onChange={(e) =>
                                    handleBundleLotWholesaleChange(
                                      e.target.value,
                                    )
                                  }
                                  placeholder="e.g. 940"
                                />
                              </div>
                              <div>
                                <label className="field-label">
                                  Wholesale / {bUnit} ({sym}, auto)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="input tabular"
                                  value={bundleDraft.bundleWholesale}
                                  onChange={(e) =>
                                    handleBundleWholesaleChange(e.target.value)
                                  }
                                  placeholder="Auto"
                                />
                              </div>
                            </div>
                            {hasWs && (
                              <div
                                className="tabular"
                                style={{
                                  marginTop: -6,
                                  fontSize: 11.5,
                                  color: 'var(--text-muted)',
                                }}
                              >
                                Auto Wholesale / {form.unit}:{' '}
                                <strong>
                                  {formatCurrency(
                                    Number(form.wholesalePrice) || 0,
                                    sym,
                                  )}
                                </strong>
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <div className="form-grid">
                              <div>
                                <label className="field-label">
                                  Buy / {bUnit} ({sym})
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="input tabular"
                                  value={bundleDraft.bundleBuy}
                                  onChange={(e) =>
                                    handleBundleBuyChange(e.target.value)
                                  }
                                  placeholder="0"
                                />
                              </div>
                              <div>
                                <label className="field-label">
                                  Sell / {bUnit} ({sym}) *
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  required
                                  className="input tabular"
                                  value={form.bundlePrice}
                                  onChange={(e) =>
                                    handleBundlePriceChange(e.target.value)
                                  }
                                  placeholder="e.g. 25"
                                />
                              </div>
                            </div>
                            <div className="form-grid">
                              <div>
                                <label className="field-label">
                                  Buy / {form.unit} ({sym}, auto)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="input tabular"
                                  value={form.costPrice}
                                  onChange={(e) =>
                                    handleUnitPriceChange(
                                      'costPrice',
                                      e.target.value,
                                    )
                                  }
                                  placeholder="0"
                                />
                              </div>
                              <div>
                                <label className="field-label">
                                  Sell / {form.unit} ({sym}, auto)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="input tabular"
                                  value={form.sellingPrice}
                                  onChange={(e) =>
                                    handleUnitPriceChange(
                                      'sellingPrice',
                                      e.target.value,
                                    )
                                  }
                                  placeholder="0"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="field-label">
                                Wholesale / {bUnit} ({sym}, optional)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                className="input tabular"
                                value={bundleDraft.bundleWholesale}
                                onChange={(e) =>
                                  handleBundleWholesaleChange(e.target.value)
                                }
                                placeholder="Leave blank if none"
                              />
                            </div>
                          </>
                        )}

                        <div className="inv-profit-compare tabular">
                          <div className="inv-profit-col">
                            <span className="inv-more-label">
                              Retail (+ / -) % (Per {bUnit})
                            </span>
                            <div style={{ marginTop: 2 }}>
                              <span
                                className={`badge ${rInfo.status === 'loss'
                                    ? 'badge-danger'
                                    : rInfo.status === 'profit'
                                      ? 'badge-success'
                                      : 'badge-neutral'
                                  }`}
                              >
                                {formatPercentOnly(rInfo)}
                              </span>
                            </div>
                          </div>

                          <div className="inv-profit-col">
                            <span
                              className="inv-more-label"
                              style={{ color: 'var(--primary-ink)' }}
                            >
                              Wholesale (+ / -) % (
                              {form.packUnit
                                ? `Per ${form.packUnit}`
                                : meta.lotLabel || `Per ${bUnit}`}
                              )
                            </span>
                            <div style={{ marginTop: 2 }}>
                              {wInfo ? (
                                <span
                                  className={`badge ${wInfo.status === 'loss'
                                      ? 'badge-danger'
                                      : wInfo.status === 'profit'
                                        ? 'badge-success'
                                        : 'badge-neutral'
                                    }`}
                                >
                                  {formatPercentOnly(wInfo)}
                                </span>
                              ) : (
                                <span className="inv-inline-meta">Not entered</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </>
                    );
                  })()}

                  {packagingMode === 'pack' && (() => {
                    const pUnit = form.packUnit || 'pack';
                    const perPack = Number(form.unitsPerPack) || 0;
                    const cost = Number(form.costPrice) || 0;
                    const retail = Number(form.sellingPrice) || 0;
                    const rInfo = computeProfitMargin(cost, retail);
                    const packCost =
                      perPack > 1
                        ? computePackRateFromUnit(cost, perPack)
                        : cost;
                    const hasWs = packRateDraft.wholesale.trim() !== '';
                    const wsPackVal = hasWs
                      ? Number(packRateDraft.wholesale) || 0
                      : null;
                    const wInfo =
                      wsPackVal !== null
                        ? computeProfitMargin(packCost, wsPackVal)
                        : null;
                    return (
                      <>
                        <div className="form-grid">
                          <div>
                            <label className="field-label">
                              Buy / {pUnit} ({sym})
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              className="input tabular"
                              value={packRateDraft.cost}
                              onChange={(e) =>
                                handlePackRateChange('cost', e.target.value)
                              }
                              placeholder="0"
                            />
                          </div>
                          <div>
                            <label className="field-label">
                              Buy / {form.unit} ({sym}, auto)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              className="input tabular"
                              value={form.costPrice}
                              onChange={(e) =>
                                handleUnitPriceChange(
                                  'costPrice',
                                  e.target.value,
                                )
                              }
                              placeholder="0"
                            />
                          </div>
                        </div>

                        <div className="form-grid">
                          <div>
                            <label className="field-label">
                              Retail / {pUnit} ({sym})
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              className="input tabular"
                              value={packRateDraft.retail}
                              onChange={(e) =>
                                handlePackRateChange('retail', e.target.value)
                              }
                              placeholder="0"
                            />
                          </div>
                          <div>
                            <label className="field-label">
                              Retail / {form.unit} ({sym}) *
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              required
                              className="input tabular"
                              value={form.sellingPrice}
                              onChange={(e) =>
                                handleUnitPriceChange(
                                  'sellingPrice',
                                  e.target.value,
                                )
                              }
                              placeholder="0"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="field-label">
                            Wholesale / {pUnit} ({sym}, optional)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            className="input tabular"
                            value={packRateDraft.wholesale}
                            onChange={(e) =>
                              handlePackRateChange('wholesale', e.target.value)
                            }
                            placeholder={`Rate per 1 ${pUnit}`}
                          />
                        </div>

                        <div className="inv-profit-compare tabular">
                          <div className="inv-profit-col">
                            <span className="inv-more-label">
                              Retail (+ / -) % (Per {form.unit})
                            </span>
                            <div style={{ marginTop: 2 }}>
                              <span
                                className={`badge ${rInfo.status === 'loss'
                                    ? 'badge-danger'
                                    : rInfo.status === 'profit'
                                      ? 'badge-success'
                                      : 'badge-neutral'
                                  }`}
                              >
                                {formatPercentOnly(rInfo)}
                              </span>
                            </div>
                          </div>

                          <div className="inv-profit-col">
                            <span
                              className="inv-more-label"
                              style={{ color: 'var(--primary-ink)' }}
                            >
                              Wholesale (+ / -) % (Per {pUnit})
                            </span>
                            <div style={{ marginTop: 2 }}>
                              {wInfo ? (
                                <span
                                  className={`badge ${wInfo.status === 'loss'
                                      ? 'badge-danger'
                                      : wInfo.status === 'profit'
                                        ? 'badge-success'
                                        : 'badge-neutral'
                                    }`}
                                >
                                  {formatPercentOnly(wInfo)}
                                </span>
                              ) : (
                                <span className="inv-inline-meta">Not entered</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </>
                    );
                  })()}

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
                    packUnit={form.packUnit || undefined}
                    unitsPerPack={Number(form.unitsPerPack) || undefined}
                    unitLabel={form.unit}
                    onApplyValue={(target, value) => {
                      const formField =
                        target === 'cost'
                          ? 'costPrice'
                          : target === 'retail'
                            ? 'sellingPrice'
                            : 'wholesalePrice';
                      handleUnitPriceChange(formField, value);
                      const hasPack =
                        Boolean(form.packUnit) && Number(form.unitsPerPack) > 1;
                      const label =
                        target === 'cost'
                          ? `Cost Price / ${form.unit}`
                          : target === 'retail'
                            ? `Retail Price / ${form.unit}`
                            : `Wholesale Price / ${hasPack ? form.packUnit : form.unit}`;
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
              {((restockTarget.packUnit &&
                restockTarget.unitsPerPack &&
                restockTarget.unitsPerPack > 1) ||
                (restockTarget.bundleUnit &&
                  restockTarget.unitsPerBundle &&
                  restockTarget.unitsPerBundle > 1)) && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      restockMode === 'unit' ? 'btn-primary' : ''
                    }`}
                    onClick={() => setRestockMode('unit')}
                  >
                    In {restockTarget.unit}
                  </button>
                  {restockTarget.bundleUnit &&
                    restockTarget.unitsPerBundle &&
                    restockTarget.unitsPerBundle > 1 && (
                      <button
                        type="button"
                        className={`btn btn-sm ${
                          restockMode === 'bundle' ? 'btn-primary' : ''
                        }`}
                        onClick={() => setRestockMode('bundle')}
                      >
                        In {restockTarget.bundleUnit} (×
                        {restockTarget.unitsPerBundle} {restockTarget.unit})
                      </button>
                    )}
                  {restockTarget.packUnit &&
                    restockTarget.unitsPerPack &&
                    restockTarget.unitsPerPack > 1 && (
                      <button
                        type="button"
                        className={`btn btn-sm ${
                          restockMode === 'pack' ? 'btn-primary' : ''
                        }`}
                        onClick={() => setRestockMode('pack')}
                      >
                        In {restockTarget.packUnit} (×
                        {restockTarget.unitsPerPack} {restockTarget.unit})
                      </button>
                    )}
                </div>
              )}
              <div>
                <label className="field-label">
                  Add Quantity (
                  {restockMode === 'pack' && restockTarget.packUnit
                    ? restockTarget.packUnit
                    : restockMode === 'bundle' && restockTarget.bundleUnit
                      ? restockTarget.bundleUnit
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
              {restockMode === 'pack' &&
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
              {restockMode === 'bundle' &&
                restockTarget.bundleUnit &&
                restockTarget.unitsPerBundle &&
                restockTarget.unitsPerBundle > 1 && (
                  <div style={{ fontSize: 12, color: 'var(--primary-ink)' }}>
                    Adds{' '}
                    <strong>
                      {roundMoney(
                        (Number(restockQty) || 0) * restockTarget.unitsPerBundle,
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
                disabled={Boolean(actionBusyLabel)}
                onClick={() => setRestockTarget(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={Boolean(actionBusyLabel)}
              >
                Update Stock
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Ask-Once Confirmation Modal for Edit / Delete / Restock */}
      {pendingAction && (
        <div
          className="modal-backdrop"
          onClick={() => setPendingAction(null)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 400 }}
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                {pendingAction.type === 'delete'
                  ? 'Confirm Delete Product'
                  : pendingAction.type === 'edit'
                    ? 'Confirm Edit Product'
                    : 'Confirm Restock / Stock Change'}
              </h3>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ padding: 6 }}
                onClick={() => setPendingAction(null)}
                aria-label="Close confirmation"
              >
                <X size={16} />
              </button>
            </div>
            <div
              className="modal-body"
              style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5 }}>
                {pendingAction.type === 'delete' ? (
                  <>
                    Are you sure you want to delete{' '}
                    <strong>{pendingAction.product.name}</strong> from your
                    inventory?
                  </>
                ) : pendingAction.type === 'edit' ? (
                  <>
                    Do you want to edit{' '}
                    <strong>{pendingAction.product.name}</strong>?
                  </>
                ) : pendingAction.type === 'restock' ? (
                  <>
                    Do you want to restock{' '}
                    <strong>{pendingAction.product.name}</strong>? (Current
                    stock:{' '}
                    <strong>
                      {pendingAction.product.stock}{' '}
                      {pendingAction.product.unit}
                    </strong>
                    )
                  </>
                ) : (
                  <>
                    Do you want to{' '}
                    <strong>
                      {pendingAction.delta > 0 ? 'increase' : 'decrease'}
                    </strong>{' '}
                    stock of <strong>{pendingAction.product.name}</strong> by{' '}
                    <strong>
                      {Math.abs(pendingAction.delta)}{' '}
                      {pendingAction.product.unit}
                    </strong>
                    ? (Current:{' '}
                    <strong>
                      {pendingAction.product.stock}{' '}
                      {pendingAction.product.unit}
                    </strong>
                    )
                  </>
                )}
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn"
                onClick={() => setPendingAction(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`btn ${pendingAction.type === 'delete' ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => void confirmPendingAction()}
              >
                {pendingAction.type === 'delete'
                  ? 'Yes, Delete'
                  : pendingAction.type === 'edit'
                    ? 'Yes, Edit'
                    : pendingAction.type === 'restock'
                      ? 'Yes, Restock'
                      : 'Yes, Update Stock'}
              </button>
            </div>
          </div>
        </div>
      )}

      {actionBusyLabel && (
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
            <strong>{actionBusyLabel}</strong>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Saving to database, please wait
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
