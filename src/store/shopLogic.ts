import type {
  Customer,
  DebtTransaction,
  Invoice,
  InvoiceItem,
  InvoicePaymentMode,
  InvoiceStatus,
  MoneyRecord,
  PaymentMethod,
  Product,
  ShopSettings,
  ShopState,
} from '../types/shop.ts';

export const STORE_VERSION = 1;
export const STORAGE_KEY = 'shopledger_state_v1';

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatCurrency(amount: number, symbol = '₹'): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  const prefix = amount < 0 ? '-' : '';
  return symbol ? `${prefix}${symbol}${formatted}` : `${prefix}${formatted}`;
}

export const DEFAULT_SETTINGS: ShopSettings = {
  shopName: 'My Local Shop',
  shopPhone: '+91 98765 43210',
  shopAddress: 'Main Market Road',
  currencySymbol: '₹',
  defaultTaxPercent: 0,
  taxLabel: 'GST',
  receiptFooter: 'Thank you for your business! Visit again.',
  nextInvoiceNumber: 1001,
};

export function createEmptyState(settings: Partial<ShopSettings> = {}): ShopState {
  return {
    version: STORE_VERSION,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    products: [],
    customers: [],
    debtTransactions: [],
    invoices: [],
    moneyRecords: [],
  };
}

export function createDemoState(): ShopState {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();
  const daysAgo = (d: number) => new Date(now - d * 24 * 3600 * 1000).toISOString();

  const products: Product[] = [
    {
      id: 'prod_rice',
      name: 'Basmati Rice (5 kg)',
      sku: 'GRC-101',
      category: 'Groceries',
      unit: 'bag',
      costPrice: 410,
      sellingPrice: 480,
      stock: 18,
      lowStockThreshold: 5,
      updatedAt: daysAgo(2),
    },
    {
      id: 'prod_oil',
      name: 'Sunflower Cooking Oil (1 L)',
      sku: 'GRC-102',
      category: 'Groceries',
      unit: 'bottle',
      costPrice: 128,
      sellingPrice: 155,
      stock: 4,
      lowStockThreshold: 6,
      updatedAt: daysAgo(1),
    },
    {
      id: 'prod_milk',
      name: 'Fresh Full Cream Milk (1 L)',
      sku: 'DRY-201',
      category: 'Dairy',
      unit: 'pack',
      costPrice: 58,
      sellingPrice: 66,
      stock: 24,
      lowStockThreshold: 8,
      updatedAt: hoursAgo(5),
    },
    {
      id: 'prod_tea',
      name: 'Assam Gold Tea (500 g)',
      sku: 'BEV-301',
      category: 'Beverages',
      unit: 'pack',
      costPrice: 185,
      sellingPrice: 230,
      stock: 12,
      lowStockThreshold: 4,
      updatedAt: daysAgo(3),
    },
    {
      id: 'prod_sugar',
      name: 'Refined Sugar (1 kg)',
      sku: 'GRC-105',
      category: 'Groceries',
      unit: 'kg',
      costPrice: 40,
      sellingPrice: 48,
      stock: 3,
      lowStockThreshold: 10,
      updatedAt: hoursAgo(12),
    },
    {
      id: 'prod_soap',
      name: 'Herbal Bath Soap (Pack of 4)',
      sku: 'HHD-401',
      category: 'Household',
      unit: 'pack',
      costPrice: 112,
      sellingPrice: 140,
      stock: 15,
      lowStockThreshold: 5,
      updatedAt: daysAgo(4),
    },
  ];

  const customers: Customer[] = [
    {
      id: 'cust_ramesh',
      name: 'Ramesh Sharma',
      phone: '9820112233',
      address: 'Lane 4, Shanti Nagar',
      notes: 'Monthly grocery account',
      creditLimit: 5000,
      createdAt: daysAgo(14),
    },
    {
      id: 'cust_priya',
      name: 'Priya Verma',
      phone: '9811445566',
      address: 'Block B, Green Park',
      notes: 'Pays every Saturday via UPI',
      creditLimit: 3000,
      createdAt: daysAgo(10),
    },
    {
      id: 'cust_khan',
      name: 'Imran Khan',
      phone: '9900778899',
      address: 'Station Road',
      notes: '',
      creditLimit: 4000,
      createdAt: daysAgo(6),
    },
  ];

  const invoices: Invoice[] = [
    {
      id: 'inv_1001',
      invoiceNumber: 'INV-1001',
      customerId: 'cust_ramesh',
      customerName: 'Ramesh Sharma',
      items: [
        {
          productId: 'prod_rice',
          name: 'Basmati Rice (5 kg)',
          sku: 'GRC-101',
          unit: 'bag',
          qty: 2,
          unitPrice: 480,
          costPrice: 410,
          lineTotal: 960,
        },
        {
          productId: 'prod_oil',
          name: 'Sunflower Cooking Oil (1 L)',
          sku: 'GRC-102',
          unit: 'bottle',
          qty: 2,
          unitPrice: 155,
          costPrice: 128,
          lineTotal: 310,
        },
      ],
      subtotal: 1270,
      discount: 20,
      taxPercent: 0,
      taxAmount: 0,
      total: 1250,
      amountPaid: 500,
      amountDue: 750,
      paymentMode: 'Split',
      status: 'partial',
      note: 'Rest on Udhar',
      createdAt: daysAgo(2),
    },
    {
      id: 'inv_1002',
      invoiceNumber: 'INV-1002',
      customerId: 'cust_priya',
      customerName: 'Priya Verma',
      items: [
        {
          productId: 'prod_tea',
          name: 'Assam Gold Tea (500 g)',
          sku: 'BEV-301',
          unit: 'pack',
          qty: 1,
          unitPrice: 230,
          costPrice: 185,
          lineTotal: 230,
        },
        {
          productId: 'prod_milk',
          name: 'Fresh Full Cream Milk (1 L)',
          sku: 'DRY-201',
          unit: 'pack',
          qty: 3,
          unitPrice: 66,
          costPrice: 58,
          lineTotal: 198,
        },
      ],
      subtotal: 428,
      discount: 0,
      taxPercent: 0,
      taxAmount: 0,
      total: 428,
      amountPaid: 428,
      amountDue: 0,
      paymentMode: 'UPI',
      status: 'paid',
      note: '',
      createdAt: hoursAgo(3),
    },
  ];

  const debtTransactions: DebtTransaction[] = [
    {
      id: 'tx_1',
      customerId: 'cust_ramesh',
      type: 'credit_sale',
      amount: 750,
      note: 'Balance due on INV-1001',
      invoiceId: 'inv_1001',
      invoiceNumber: 'INV-1001',
      createdAt: daysAgo(2),
    },
    {
      id: 'tx_2',
      customerId: 'cust_ramesh',
      type: 'payment',
      amount: 250,
      paymentMethod: 'Cash',
      note: 'Partial cash payment',
      createdAt: daysAgo(1),
    },
    {
      id: 'tx_3',
      customerId: 'cust_khan',
      type: 'adjustment_add',
      amount: 1150,
      note: 'Previous register opening balance',
      createdAt: daysAgo(5),
    },
  ];

  const moneyRecords: MoneyRecord[] = [
    {
      id: 'mr_cap',
      type: 'asset',
      title: 'Shop Capital Investment',
      category: 'Capital / Investment',
      amount: 50000,
      date: getLocalTodayYmd(new Date(now - 7 * 24 * 3600 * 1000)),
      notes: 'Owner opening shop investment',
      updatedAt: daysAgo(7),
    },
    {
      id: 'mr_cash',
      type: 'asset',
      title: 'Cash in Counter & Bank',
      category: 'Cash & Bank',
      amount: 8500,
      date: getLocalTodayYmd(new Date(now)),
      notes: 'Available liquid cash balance',
      updatedAt: hoursAgo(2),
    },
    {
      id: 'mr_sup',
      type: 'liability',
      title: 'Wholesaler Stock Payable',
      category: 'Supplier Payable',
      amount: 12000,
      date: getLocalTodayYmd(new Date(now - 2 * 24 * 3600 * 1000)),
      notes: 'Pending mandi wholesaler invoice',
      updatedAt: daysAgo(2),
    },
  ];

  return {
    version: STORE_VERSION,
    settings: {
      ...DEFAULT_SETTINGS,
      nextInvoiceNumber: 1003,
    },
    products,
    customers,
    debtTransactions,
    invoices,
    moneyRecords,
  };
}

export function getCustomerBalance(
  customerId: string,
  transactions: DebtTransaction[],
): number {
  let balance = 0;
  for (const tx of transactions) {
    if (tx.customerId !== customerId) continue;
    if (tx.type === 'credit_sale' || tx.type === 'adjustment_add') {
      balance += tx.amount;
    } else if (tx.type === 'payment' || tx.type === 'adjustment_sub') {
      balance -= tx.amount;
    }
  }
  return roundMoney(balance);
}

export function getTotalOutstandingDebt(state: ShopState): number {
  let total = 0;
  for (const c of state.customers) {
    const bal = getCustomerBalance(c.id, state.debtTransactions);
    if (bal > 0) total += bal;
  }
  return roundMoney(total);
}

export interface CartLineInput {
  productId: string;
  qty: number;
  unitPrice?: number;
  sellByPack?: boolean;
  sellUnit?: 'unit' | 'bundle' | 'pack';
  priceTier?: 'retail' | 'wholesale';
}

export interface ProfitMarginInfo {
  amount: number;
  percent: number | null;
  status: 'profit' | 'loss' | 'even';
}

export function computeUnitRateFromPack(
  packRate: number,
  unitsPerPack: number,
): number {
  const rate = Number(packRate);
  const perPack = Number(unitsPerPack);
  if (!Number.isFinite(rate) || !Number.isFinite(perPack) || perPack <= 0) {
    return 0;
  }
  return Math.max(0, roundMoney(rate / perPack));
}

export function computePackRateFromUnit(
  unitRate: number,
  unitsPerPack: number,
): number {
  const rate = Number(unitRate);
  const perPack = Number(unitsPerPack);
  if (!Number.isFinite(rate) || !Number.isFinite(perPack) || perPack <= 0) {
    return 0;
  }
  return Math.max(0, roundMoney(rate * perPack));
}

export function computeUnitsPerGroupFromStock(
  totalStock: number,
  groupCount: number,
): number {
  const stock = Number(totalStock);
  const count = Number(groupCount);
  if (!Number.isFinite(stock) || !Number.isFinite(count) || stock <= 0 || count <= 0) {
    return 0;
  }
  return Math.max(0, roundMoney(stock / count));
}

export function formatBundleDivisionSummary(params: {
  totalStock: number;
  unitsPerBundle: number;
  unitLabel: string;
  bundleLabel: string;
  packLabel?: string;
  bundlesPerPack?: number;
}): string {
  const perBundle = Number(params.unitsPerBundle) || 0;
  if (perBundle <= 1 || !params.bundleLabel.trim()) return '';
  const unit = params.unitLabel.trim() || 'pcs';
  const bundle = params.bundleLabel.trim();
  const stock = Number(params.totalStock) || 0;
  const pack = (params.packLabel ?? '').trim();
  const bundlesPerPack = Number(params.bundlesPerPack) || 0;

  if (stock > 0) {
    const fullBundles = Math.floor(stock / perBundle);
    const remainder = roundMoney(stock - fullBundles * perBundle);
    const basePart =
      remainder > 0
        ? `${fullBundles} ${bundle} × ${perBundle} ${unit} + ${remainder} ${unit} = ${stock} ${unit}`
        : `${fullBundles} ${bundle} × ${perBundle} ${unit} = ${stock} ${unit}`;
    if (pack && bundlesPerPack > 0) {
      const fullPacks = Math.floor(fullBundles / bundlesPerPack);
      if (fullPacks > 0 && remainder === 0 && fullBundles % bundlesPerPack === 0) {
        return `${fullPacks} ${pack} = ${basePart}`;
      }
      return `1 ${pack} (${bundlesPerPack} ${bundle} × ${perBundle} ${unit}) • Stock: ${basePart}`;
    }
    return basePart;
  }

  if (pack && bundlesPerPack > 0) {
    return `1 ${pack} = ${bundlesPerPack} ${bundle} × ${perBundle} ${unit} = ${roundMoney(bundlesPerPack * perBundle)} ${unit}`;
  }
  return `1 ${bundle} = ${perBundle} ${unit}`;
}

export interface CategoryInventorySummary {
  category: string;
  itemCount: number;
  totalUnits: number;
  costValue: number;
  retailValue: number;
  expectedProfit: number;
  profitPercent: number | null;
  healthyCount: number;
  lowCount: number;
  outCount: number;
}

export function getProductRetailStockValue(product: Product): number {
  const positiveStock = Math.max(0, Number(product.stock) || 0);
  if (positiveStock <= 0) return 0;
  const hasBundle =
    Boolean(product.bundleUnit) &&
    typeof product.unitsPerBundle === 'number' &&
    product.unitsPerBundle > 1;
  if (hasBundle && product.bundlePrice !== undefined) {
    return roundMoney(
      (positiveStock / product.unitsPerBundle!) * product.bundlePrice,
    );
  }
  return roundMoney(positiveStock * (Number(product.sellingPrice) || 0));
}

export function computeCategoryInventoryAnalytics(
  products: Product[],
): CategoryInventorySummary[] {
  const map = new Map<
    string,
    {
      category: string;
      itemCount: number;
      totalUnits: number;
      costValue: number;
      retailValue: number;
      healthyCount: number;
      lowCount: number;
      outCount: number;
    }
  >();

  for (const p of products) {
    const cat = (p.category || '').trim() || 'General';
    const key = cat.toLowerCase();
    let entry = map.get(key);
    if (!entry) {
      entry = {
        category: cat,
        itemCount: 0,
        totalUnits: 0,
        costValue: 0,
        retailValue: 0,
        healthyCount: 0,
        lowCount: 0,
        outCount: 0,
      };
      map.set(key, entry);
    }

    const positiveStock = Math.max(0, Number(p.stock) || 0);
    entry.itemCount += 1;
    entry.totalUnits = roundMoney(entry.totalUnits + positiveStock);
    entry.costValue = roundMoney(
      entry.costValue + positiveStock * (Number(p.costPrice) || 0),
    );
    entry.retailValue = roundMoney(
      entry.retailValue + getProductRetailStockValue(p),
    );

    if (p.stock <= 0) {
      entry.outCount += 1;
    } else if (p.stock <= p.lowStockThreshold) {
      entry.lowCount += 1;
    } else {
      entry.healthyCount += 1;
    }
  }

  return Array.from(map.values())
    .map((entry) => {
      const expectedProfit = roundMoney(entry.retailValue - entry.costValue);
      const profitPercent =
        entry.costValue > 0
          ? roundMoney((expectedProfit / entry.costValue) * 100)
          : null;
      return {
        ...entry,
        expectedProfit,
        profitPercent,
      };
    })
    .sort((a, b) => {
      if (b.retailValue !== a.retailValue) return b.retailValue - a.retailValue;
      if (b.itemCount !== a.itemCount) return b.itemCount - a.itemCount;
      return a.category.localeCompare(b.category);
    });
}

export interface StockBarInfo {
  percent: number;
  isBelowOnePack: boolean;
  label: string;
}

export interface StockDivisionDisplay {
  badgeText: string;
  fraction: string;
  containerUnit: string;
  containerCapacity: number;
  percent: number;
  remainingToFull: number;
  summaryText: string;
}

export function getStockDivisionDisplay(
  product: Product,
): StockDivisionDisplay | null {
  const unit = (product.unit || 'pcs').trim() || 'pcs';
  const hasPack =
    Boolean(product.packUnit) &&
    typeof product.unitsPerPack === 'number' &&
    product.unitsPerPack > 1;
  const hasBundle =
    Boolean(product.bundleUnit) &&
    typeof product.unitsPerBundle === 'number' &&
    product.unitsPerBundle > 1;

  if (!hasPack && !hasBundle) return null;

  const containerUnit = hasPack ? product.packUnit! : product.bundleUnit!;
  const containerCapacity = hasPack
    ? product.unitsPerPack!
    : product.unitsPerBundle!;
  const stock = Math.max(0, roundMoney(Number(product.stock) || 0));

  if (stock <= 0) {
    return {
      badgeText: `0/${containerCapacity} ${unit}`,
      fraction: `0/${containerCapacity}`,
      containerUnit,
      containerCapacity,
      percent: 0,
      remainingToFull: containerCapacity,
      summaryText: `0/${containerCapacity} ${unit} (0% of 1 ${containerUnit})`,
    };
  }

  if (stock < containerCapacity) {
    const percent = Math.min(
      99,
      Math.max(1, Math.round((stock / containerCapacity) * 100)),
    );
    const remainingToFull = roundMoney(containerCapacity - stock);
    return {
      badgeText: `${stock}/${containerCapacity} ${unit}`,
      fraction: `${stock}/${containerCapacity}`,
      containerUnit,
      containerCapacity,
      percent,
      remainingToFull,
      summaryText: `${stock}/${containerCapacity} ${unit} (${percent}% of 1 ${containerUnit} · ${remainingToFull} ${unit} needed for 1 full ${containerUnit})`,
    };
  }

  const fullContainers = Math.floor(stock / containerCapacity);
  const rem = roundMoney(stock - fullContainers * containerCapacity);
  const fraction =
    rem > 0
      ? `${fullContainers} ${containerUnit} + ${rem}/${containerCapacity}`
      : `${stock}/${containerCapacity}`;
  const badgeText =
    rem > 0
      ? `${fullContainers} ${containerUnit} + ${rem}/${containerCapacity} ${unit}`
      : fullContainers === 1
        ? `${stock}/${containerCapacity} ${unit}`
        : `${stock} ${unit}`;
  const summaryText =
    rem > 0
      ? `${fullContainers} ${containerUnit} + ${rem}/${containerCapacity} ${unit} (100% · ≥ 1 ${containerUnit})`
      : `${fullContainers} ${containerUnit} (${stock}/${containerCapacity} ${unit} · 100%)`;

  return {
    badgeText,
    fraction,
    containerUnit,
    containerCapacity,
    percent: 100,
    remainingToFull: 0,
    summaryText,
  };
}

/**
 * Computes stock progress bar against 1 full bulk pack (bori/peti/box) or bundle when configured,
 * or lowStockThreshold otherwise: >= 1 pack -> 100%, < 1 pack -> proportional fill (rest empty).
 */
export function getStockPackProgress(product: Product): StockBarInfo {
  if (product.stock <= 0) {
    return { percent: 0, isBelowOnePack: true, label: '0% (Out)' };
  }
  const hasPack =
    Boolean(product.packUnit) &&
    typeof product.unitsPerPack === 'number' &&
    product.unitsPerPack > 1;
  if (hasPack) {
    const target = product.unitsPerPack!;
    if (product.stock >= target) {
      return {
        percent: 100,
        isBelowOnePack: false,
        label: `100% (>= 1 ${product.packUnit})`,
      };
    }
    const percent = Math.min(
      99,
      Math.max(1, Math.round((product.stock / target) * 100)),
    );
    return {
      percent,
      isBelowOnePack: true,
      label: `${percent}% of 1 ${product.packUnit}`,
    };
  }
  const hasBundle =
    Boolean(product.bundleUnit) &&
    typeof product.unitsPerBundle === 'number' &&
    product.unitsPerBundle > 1;
  if (hasBundle) {
    const target = product.unitsPerBundle!;
    if (product.stock >= target) {
      return {
        percent: 100,
        isBelowOnePack: false,
        label: `100% (>= 1 ${product.bundleUnit})`,
      };
    }
    const percent = Math.min(
      99,
      Math.max(1, Math.round((product.stock / target) * 100)),
    );
    return {
      percent,
      isBelowOnePack: true,
      label: `${percent}% of 1 ${product.bundleUnit}`,
    };
  }
  const target =
    product.lowStockThreshold > 0 ? product.lowStockThreshold : 1;
  if (product.stock >= target) {
    return { percent: 100, isBelowOnePack: false, label: '100%' };
  }
  const percent = Math.min(
    99,
    Math.max(1, Math.round((product.stock / target) * 100)),
  );
  return { percent, isBelowOnePack: true, label: `${percent}%` };
}

export type ProductSortBy =
  | 'date_desc'
  | 'date_asc'
  | 'profit_desc'
  | 'profit_asc'
  | 'profit_pct_desc'
  | 'expiry_asc'
  | 'mfd_desc'
  | 'name_asc';

export interface ExpiryStatusInfo {
  status: 'expired' | 'soon' | 'ok';
  daysRemaining: number;
}

export function getLocalTodayYmd(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getExpiryStatus(
  expiryDate: string | undefined,
  todayYmd = getLocalTodayYmd(),
): ExpiryStatusInfo | null {
  if (!expiryDate) return null;
  const expMs = new Date(`${expiryDate}T00:00:00Z`).getTime();
  const todayMs = new Date(`${todayYmd}T00:00:00Z`).getTime();
  if (!Number.isFinite(expMs) || !Number.isFinite(todayMs)) return null;
  const daysRemaining = Math.round((expMs - todayMs) / 86400000);
  const status: ExpiryStatusInfo['status'] =
    daysRemaining < 0 ? 'expired' : daysRemaining <= 30 ? 'soon' : 'ok';
  return { status, daysRemaining };
}

export function sortProducts(
  products: Product[],
  sortBy: ProductSortBy,
): Product[] {
  const list = [...products];
  list.sort((a, b) => {
    switch (sortBy) {
      case 'date_desc':
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      case 'date_asc':
        return (a.updatedAt || '').localeCompare(b.updatedAt || '');
      case 'profit_desc':
        return (
          roundMoney(b.sellingPrice - b.costPrice) -
          roundMoney(a.sellingPrice - a.costPrice)
        );
      case 'profit_asc':
        return (
          roundMoney(a.sellingPrice - a.costPrice) -
          roundMoney(b.sellingPrice - b.costPrice)
        );
      case 'profit_pct_desc': {
        const aPct = computeProfitMargin(a.costPrice, a.sellingPrice).percent;
        const bPct = computeProfitMargin(b.costPrice, b.sellingPrice).percent;
        return (bPct ?? -Infinity) - (aPct ?? -Infinity);
      }
      case 'expiry_asc': {
        if (a.expiryDate && b.expiryDate) {
          return a.expiryDate.localeCompare(b.expiryDate);
        }
        if (a.expiryDate) return -1;
        if (b.expiryDate) return 1;
        return a.name.localeCompare(b.name);
      }
      case 'mfd_desc': {
        if (a.mfdDate && b.mfdDate) {
          return b.mfdDate.localeCompare(a.mfdDate);
        }
        if (a.mfdDate) return -1;
        if (b.mfdDate) return 1;
        return a.name.localeCompare(b.name);
      }
      case 'name_asc':
        return a.name.localeCompare(b.name);
    }
  });
  return list;
}

export function computeProfitMargin(
  costPrice: number,
  sellingOrWholesalePrice: number,
): ProfitMarginInfo {
  const cost = Math.max(0, roundMoney(Number(costPrice) || 0));
  const price = Math.max(0, roundMoney(Number(sellingOrWholesalePrice) || 0));
  const amount = roundMoney(price - cost);
  const percent = cost > 0 ? roundMoney((amount / cost) * 100) : null;
  const status: ProfitMarginInfo['status'] =
    amount > 0 ? 'profit' : amount < 0 ? 'loss' : 'even';
  return { amount, percent, status };
}

function sanitizeOptionalDate(raw: unknown, label: string): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const trimmed = String(raw).trim();
  if (!trimmed) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error(`${label} must be a valid YYYY-MM-DD date.`);
  }
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    throw new Error(`${label} is not a valid calendar date.`);
  }
  return trimmed;
}

export function sanitizeProductInput(
  input: Omit<Product, 'id' | 'updatedAt'> & { id?: string },
): Product {
  if (!input.name || !input.name.trim()) {
    throw new Error('Product name is required.');
  }
  const cleanBundleUnit = (input.bundleUnit ?? '').trim();
  const rawUnitsPerBundle = Number(input.unitsPerBundle) || 0;
  const hasBundle = Boolean(cleanBundleUnit) && rawUnitsPerBundle > 1;
  const rawBundlePrice = input.bundlePrice;
  const hasBundlePrice =
    hasBundle &&
    rawBundlePrice !== undefined &&
    rawBundlePrice !== null &&
    String(rawBundlePrice).trim() !== '' &&
    Number.isFinite(Number(rawBundlePrice)) &&
    Number(rawBundlePrice) >= 0;
  const bundlePrice = hasBundlePrice
    ? Math.max(0, roundMoney(Number(rawBundlePrice)))
    : undefined;

  const cleanPackUnit = (input.packUnit ?? '').trim();
  const rawUnitsPerPack = Number(input.unitsPerPack) || 0;
  const hasPack = Boolean(cleanPackUnit) && rawUnitsPerPack > 1;
  if (hasBundle && hasPack && rawUnitsPerPack < rawUnitsPerBundle) {
    throw new Error(
      `Units per ${cleanPackUnit} (${rawUnitsPerPack}) cannot be less than units per ${cleanBundleUnit} (${rawUnitsPerBundle}).`,
    );
  }

  const rawSelling = Number(input.sellingPrice);
  const sellingPrice =
    Number.isFinite(rawSelling) && rawSelling > 0
      ? roundMoney(rawSelling)
      : bundlePrice !== undefined && hasBundle
        ? computeUnitRateFromPack(bundlePrice, rawUnitsPerBundle)
        : 0;

  const rawWholesale = input.wholesalePrice;
  const hasWholesale =
    rawWholesale !== undefined &&
    rawWholesale !== null &&
    String(rawWholesale).trim() !== '' &&
    Number.isFinite(Number(rawWholesale)) &&
    Number(rawWholesale) >= 0;

  const rawWholesalePack = input.wholesalePackPrice;
  const hasWholesalePack =
    hasPack &&
    rawWholesalePack !== undefined &&
    rawWholesalePack !== null &&
    String(rawWholesalePack).trim() !== '' &&
    Number.isFinite(Number(rawWholesalePack)) &&
    Number(rawWholesalePack) >= 0;

  const wholesalePackPrice = hasWholesalePack
    ? Math.max(0, roundMoney(Number(rawWholesalePack)))
    : undefined;
  const wholesalePrice = hasWholesale
    ? Math.max(0, roundMoney(Number(rawWholesale)))
    : wholesalePackPrice !== undefined
      ? computeUnitRateFromPack(wholesalePackPrice, rawUnitsPerPack)
      : undefined;

  const cleanSubCategory = (input.subCategory ?? '').trim();
  const mfdDate = sanitizeOptionalDate(input.mfdDate, 'Manufacturing date (MFD)');
  const expiryDate = sanitizeOptionalDate(input.expiryDate, 'Expiry date');
  if (mfdDate && expiryDate && expiryDate < mfdDate) {
    throw new Error('Expiry date cannot be earlier than manufacturing date (MFD).');
  }

  return {
    id: input.id || generateId('prod'),
    name: input.name.trim(),
    sku: (input.sku ?? '').trim(),
    category: (input.category ?? '').trim() || 'General',
    subCategory: cleanSubCategory || undefined,
    unit: (input.unit ?? '').trim() || 'pcs',
    bundleUnit: hasBundle ? cleanBundleUnit : undefined,
    unitsPerBundle: hasBundle ? roundMoney(rawUnitsPerBundle) : undefined,
    bundlePrice,
    packUnit: hasPack ? cleanPackUnit : undefined,
    unitsPerPack: hasPack ? roundMoney(rawUnitsPerPack) : undefined,
    costPrice: Math.max(0, roundMoney(Number(input.costPrice) || 0)),
    sellingPrice,
    wholesalePrice,
    wholesalePackPrice,
    stock: roundMoney(Number(input.stock) || 0),
    lowStockThreshold: Math.max(
      0,
      roundMoney(Number(input.lowStockThreshold) || 0),
    ),
    mfdDate,
    expiryDate,
    updatedAt: new Date().toISOString(),
  };
}

export function formatPackBreakdown(product: Product): string {
  if (product.stock <= 0) return '';
  const hasPack =
    Boolean(product.packUnit) &&
    typeof product.unitsPerPack === 'number' &&
    product.unitsPerPack > 1;
  const hasBundle =
    Boolean(product.bundleUnit) &&
    typeof product.unitsPerBundle === 'number' &&
    product.unitsPerBundle > 1;

  if (!hasPack && !hasBundle) return '';

  let remaining = product.stock;
  const parts: string[] = [];

  if (hasPack) {
    const fullPacks = Math.floor(remaining / product.unitsPerPack!);
    if (fullPacks > 0) {
      parts.push(`${fullPacks} ${product.packUnit}`);
      remaining = roundMoney(remaining - fullPacks * product.unitsPerPack!);
    }
  }

  if (hasBundle && remaining >= product.unitsPerBundle!) {
    const fullBundles = Math.floor(remaining / product.unitsPerBundle!);
    if (fullBundles > 0) {
      parts.push(`${fullBundles} ${product.bundleUnit}`);
      remaining = roundMoney(remaining - fullBundles * product.unitsPerBundle!);
    }
  }

  if (parts.length === 0) return '';
  if (remaining > 0) {
    parts.push(`${remaining} ${product.unit}`);
  }
  return parts.join(' + ');
}

export function buildInvoiceItemFromLine(
  product: Product,
  line: CartLineInput,
): InvoiceItem {
  if (!Number.isFinite(line.qty) || line.qty <= 0) {
    throw new Error(`Invalid quantity for ${product.name}.`);
  }
  const hasPack =
    Boolean(product.packUnit) &&
    typeof product.unitsPerPack === 'number' &&
    product.unitsPerPack > 1;
  const hasBundle =
    Boolean(product.bundleUnit) &&
    typeof product.unitsPerBundle === 'number' &&
    product.unitsPerBundle > 1;

  const requestedMode = line.sellUnit ?? (line.sellByPack ? 'pack' : 'unit');
  const sellMode =
    requestedMode === 'pack' && hasPack
      ? 'pack'
      : requestedMode === 'bundle' && hasBundle
        ? 'bundle'
        : 'unit';

  const multiplier =
    sellMode === 'pack'
      ? product.unitsPerPack!
      : sellMode === 'bundle'
        ? product.unitsPerBundle!
        : 1;
  const unit =
    sellMode === 'pack'
      ? product.packUnit!
      : sellMode === 'bundle'
        ? product.bundleUnit!
        : product.unit;

  const baseUnitPrice =
    line.priceTier === 'wholesale' && product.wholesalePrice !== undefined
      ? product.wholesalePrice
      : product.sellingPrice;

  let defaultUnitPrice = roundMoney(baseUnitPrice * multiplier);
  if (sellMode === 'pack') {
    if (
      line.priceTier === 'wholesale' &&
      product.wholesalePackPrice !== undefined
    ) {
      defaultUnitPrice = roundMoney(product.wholesalePackPrice);
    } else if (
      line.priceTier !== 'wholesale' &&
      hasBundle &&
      product.bundlePrice !== undefined
    ) {
      defaultUnitPrice = roundMoney(
        (product.unitsPerPack! / product.unitsPerBundle!) * product.bundlePrice,
      );
    }
  } else if (sellMode === 'bundle') {
    if (
      line.priceTier !== 'wholesale' &&
      product.bundlePrice !== undefined
    ) {
      defaultUnitPrice = roundMoney(product.bundlePrice);
    }
  }
  const unitPrice =
    line.unitPrice !== undefined && Number.isFinite(line.unitPrice)
      ? Math.max(0, roundMoney(line.unitPrice))
      : defaultUnitPrice;
  const costPrice = roundMoney(product.costPrice * multiplier);
  const qty = roundMoney(line.qty);
  const stockQty = roundMoney(qty * multiplier);

  return {
    productId: product.id,
    name: product.name,
    sku: product.sku,
    unit,
    qty,
    stockQty,
    unitPrice,
    costPrice,
    lineTotal: roundMoney(qty * unitPrice),
  };
}

export interface CheckoutInput {
  items: CartLineInput[];
  customerId?: string;
  discount: number;
  taxPercent: number;
  amountPaid: number;
  paymentMode: InvoicePaymentMode;
  note?: string;
}

export interface CheckoutTotals {
  subtotal: number;
  discount: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  amountDue: number;
  status: InvoiceStatus;
}

export function calculateCheckoutTotals(
  items: Array<{ qty: number; unitPrice: number }>,
  discount: number,
  taxPercent: number,
  amountPaid: number,
): CheckoutTotals {
  const subtotal = roundMoney(
    items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0),
  );
  const safeDiscount = Math.max(0, Math.min(roundMoney(discount), subtotal));
  const taxable = roundMoney(subtotal - safeDiscount);
  const safeTaxPercent = Math.max(0, taxPercent);
  const taxAmount = roundMoney((taxable * safeTaxPercent) / 100);
  const total = roundMoney(taxable + taxAmount);
  const safePaid = Math.max(0, Math.min(roundMoney(amountPaid), total));
  const amountDue = roundMoney(total - safePaid);

  let status: InvoiceStatus = 'paid';
  if (amountDue <= 0) {
    status = 'paid';
  } else if (safePaid > 0) {
    status = 'partial';
  } else {
    status = 'unpaid';
  }

  return {
    subtotal,
    discount: safeDiscount,
    taxAmount,
    total,
    amountPaid: safePaid,
    amountDue,
    status,
  };
}

export function createInvoiceAndUpdateState(
  state: ShopState,
  input: CheckoutInput,
): { state: ShopState; invoice: Invoice } {
  if (!input.items.length) {
    throw new Error('Add at least one item to generate a bill.');
  }

  const productMap = new Map(state.products.map((p) => [p.id, p]));
  const invoiceItems: InvoiceItem[] = [];

  for (const line of input.items) {
    const product = productMap.get(line.productId);
    if (!product) {
      throw new Error('Selected product was not found in inventory.');
    }
    invoiceItems.push(buildInvoiceItemFromLine(product, line));
  }

  const totals = calculateCheckoutTotals(
    invoiceItems,
    input.discount,
    input.taxPercent,
    input.amountPaid,
  );

  let customer: Customer | undefined;
  if (input.customerId) {
    customer = state.customers.find((c) => c.id === input.customerId);
    if (!customer) {
      throw new Error('Selected customer not found.');
    }
  }

  if (totals.amountDue > 0 && !customer) {
    throw new Error(
      'Select a customer to record unpaid/Udhar balance on this bill.',
    );
  }

  const now = new Date().toISOString();
  const invoiceNumber = `INV-${state.settings.nextInvoiceNumber}`;
  const invoice: Invoice = {
    id: generateId('inv'),
    invoiceNumber,
    customerId: customer?.id,
    customerName: customer?.name ?? 'Walk-in Customer',
    items: invoiceItems,
    subtotal: totals.subtotal,
    discount: totals.discount,
    taxPercent: Math.max(0, input.taxPercent),
    taxAmount: totals.taxAmount,
    total: totals.total,
    amountPaid: totals.amountPaid,
    amountDue: totals.amountDue,
    paymentMode: input.paymentMode,
    status: totals.status,
    note: input.note?.trim() ?? '',
    createdAt: now,
  };

  // Deduct sold quantities from inventory
  const qtyByProduct = new Map<string, number>();
  for (const item of invoiceItems) {
    const deduct = item.stockQty ?? item.qty;
    qtyByProduct.set(
      item.productId,
      roundMoney((qtyByProduct.get(item.productId) ?? 0) + deduct),
    );
  }

  const updatedProducts = state.products.map((p) => {
    const sold = qtyByProduct.get(p.id);
    if (!sold) return p;
    return {
      ...p,
      stock: roundMoney(p.stock - sold),
      updatedAt: now,
    };
  });

  const updatedTransactions = [...state.debtTransactions];
  if (totals.amountDue > 0 && customer) {
    updatedTransactions.unshift({
      id: generateId('tx'),
      customerId: customer.id,
      type: 'credit_sale',
      amount: totals.amountDue,
      note: `Due from ${invoiceNumber}`,
      invoiceId: invoice.id,
      invoiceNumber,
      createdAt: now,
    });
  }

  const nextState: ShopState = {
    ...state,
    settings: {
      ...state.settings,
      nextInvoiceNumber: state.settings.nextInvoiceNumber + 1,
    },
    products: updatedProducts,
    invoices: [invoice, ...state.invoices],
    debtTransactions: updatedTransactions,
  };

  return { state: nextState, invoice };
}

export function recordCustomerDebtEntry(
  state: ShopState,
  params: {
    customerId: string;
    type: 'payment' | 'adjustment_add' | 'adjustment_sub';
    amount: number;
    paymentMethod?: PaymentMethod;
    note: string;
  },
): ShopState {
  const customer = state.customers.find((c) => c.id === params.customerId);
  if (!customer) {
    throw new Error('Customer not found.');
  }
  const cleanAmount = roundMoney(params.amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error('Amount must be greater than zero.');
  }

  const tx: DebtTransaction = {
    id: generateId('tx'),
    customerId: customer.id,
    type: params.type,
    amount: cleanAmount,
    paymentMethod: params.type === 'payment' ? params.paymentMethod ?? 'Cash' : undefined,
    note:
      params.note.trim() ||
      (params.type === 'payment'
        ? 'Payment received'
        : params.type === 'adjustment_add'
          ? 'Manual credit added'
          : 'Manual credit waived'),
    createdAt: new Date().toISOString(),
  };

  return {
    ...state,
    debtTransactions: [tx, ...state.debtTransactions],
  };
}

export function computeInvoiceProfit(invoice: Invoice): number {
  const cost = invoice.items.reduce(
    (sum, item) => sum + item.costPrice * item.qty,
    0,
  );
  const netRevenue = invoice.subtotal - invoice.discount;
  return roundMoney(netRevenue - cost);
}

export interface FinancialSummary {
  stockCostValue: number;
  stockRetailValue: number;
  customerReceivables: number;
  totalAssets: number;
  totalLiabilities: number;
  grossBusinessValue: number;
  netShopCapital: number;
}

export function computeFinancialSummary(state: ShopState): FinancialSummary {
  let stockCostValue = 0;
  let stockRetailValue = 0;
  for (const p of state.products) {
    const qty = Math.max(0, Number(p.stock) || 0);
    stockCostValue += qty * (Number(p.costPrice) || 0);
    stockRetailValue += qty * (Number(p.sellingPrice) || 0);
  }
  stockCostValue = roundMoney(stockCostValue);
  stockRetailValue = roundMoney(stockRetailValue);

  const customerReceivables = getTotalOutstandingDebt(state);

  let totalAssets = 0;
  let totalLiabilities = 0;
  for (const r of state.moneyRecords ?? []) {
    const amt = Math.max(0, roundMoney(Number(r.amount) || 0));
    if (r.type === 'asset') totalAssets += amt;
    else if (r.type === 'liability') totalLiabilities += amt;
  }
  totalAssets = roundMoney(totalAssets);
  totalLiabilities = roundMoney(totalLiabilities);

  const grossBusinessValue = roundMoney(
    stockCostValue + customerReceivables + totalAssets,
  );
  const netShopCapital = roundMoney(grossBusinessValue - totalLiabilities);

  return {
    stockCostValue,
    stockRetailValue,
    customerReceivables,
    totalAssets,
    totalLiabilities,
    grossBusinessValue,
    netShopCapital,
  };
}

export function sanitizeMoneyRecordInput(
  input: Omit<MoneyRecord, 'id' | 'updatedAt'> & { id?: string },
): MoneyRecord {
  if (input.type !== 'asset' && input.type !== 'liability') {
    throw new Error('Record type must be either asset or liability.');
  }
  if (!input.title || !input.title.trim()) {
    throw new Error('Title is required.');
  }
  const cleanAmount = roundMoney(Number(input.amount));
  if (!Number.isFinite(cleanAmount) || cleanAmount < 0) {
    throw new Error('Amount must be zero or greater.');
  }
  const cleanDate =
    sanitizeOptionalDate(input.date, 'Record date') ?? getLocalTodayYmd();

  return {
    id: input.id || generateId('mr'),
    type: input.type,
    title: input.title.trim(),
    category:
      (input.category ?? '').trim() ||
      (input.type === 'asset' ? 'Capital / Investment' : 'Supplier Payable'),
    amount: cleanAmount,
    date: cleanDate,
    notes: (input.notes ?? '').trim(),
    updatedAt: new Date().toISOString(),
  };
}

export function parseAndValidateBackup(rawJson: string): ShopState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Please choose a valid ShopLedger backup.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file is empty or malformed.');
  }

  const obj = parsed as Record<string, unknown>;
  if (
    !obj.settings ||
    !Array.isArray(obj.products) ||
    !Array.isArray(obj.customers) ||
    !Array.isArray(obj.debtTransactions) ||
    !Array.isArray(obj.invoices)
  ) {
    throw new Error(
      'Backup file is missing required shop sections (settings, products, customers, debtTransactions, invoices).',
    );
  }

  return {
    version: typeof obj.version === 'number' ? obj.version : STORE_VERSION,
    settings: {
      ...DEFAULT_SETTINGS,
      ...(obj.settings as Partial<ShopSettings>),
    },
    products: obj.products as Product[],
    customers: obj.customers as Customer[],
    debtTransactions: obj.debtTransactions as DebtTransaction[],
    invoices: obj.invoices as Invoice[],
    moneyRecords: Array.isArray(obj.moneyRecords)
      ? (obj.moneyRecords as MoneyRecord[])
      : [],
  };
}
