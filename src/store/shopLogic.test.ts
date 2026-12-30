import { describe, expect, it } from 'vitest';
import {
  calculateCheckoutTotals,
  computeCategoryInventoryAnalytics,
  computeFinancialSummary,
  computeInvoiceProfit,
  computePackRateFromUnit,
  computeProfitMargin,
  computeUnitRateFromPack,
  computeUnitsPerGroupFromStock,
  createDemoState,
  createEmptyState,
  createInvoiceAndUpdateState,
  formatBundleDivisionSummary,
  formatPackBreakdown,
  getCustomerBalance,
  getExpiryStatus,
  getStockDivisionDisplay,
  getStockPackProgress,
  getTotalOutstandingDebt,
  parseAndValidateBackup,
  recordCustomerDebtEntry,
  sanitizeMoneyRecordInput,
  sanitizeProductInput,
  sortProducts,
} from './shopLogic';

describe('shopLogic', () => {
  it('computes checkout totals with discount, tax, and partial payment', () => {
    const totals = calculateCheckoutTotals(
      [
        { qty: 2, unitPrice: 100 },
        { qty: 1, unitPrice: 50 },
      ],
      20, // discount
      10, // 10% tax on 230 = 23
      100, // paid
    );

    expect(totals.subtotal).toBe(250);
    expect(totals.discount).toBe(20);
    expect(totals.taxAmount).toBe(23);
    expect(totals.total).toBe(253);
    expect(totals.amountPaid).toBe(100);
    expect(totals.amountDue).toBe(153);
    expect(totals.status).toBe('partial');
  });

  it('creates an invoice, deducts inventory, and records customer debt when unpaid/partial', () => {
    const initial = createDemoState();
    const riceBefore = initial.products.find((p) => p.id === 'prod_rice')!.stock;
    const balanceBefore = getCustomerBalance(
      'cust_ramesh',
      initial.debtTransactions,
    );

    const { state: next, invoice } = createInvoiceAndUpdateState(initial, {
      items: [{ productId: 'prod_rice', qty: 3 }],
      customerId: 'cust_ramesh',
      discount: 40,
      taxPercent: 0,
      amountPaid: 400,
      paymentMode: 'Split',
      note: 'Partial Udhar',
    });

    expect(invoice.total).toBe(3 * 480 - 40); // 1400
    expect(invoice.amountDue).toBe(1000);
    expect(invoice.status).toBe('partial');

    const riceAfter = next.products.find((p) => p.id === 'prod_rice')!.stock;
    expect(riceAfter).toBe(riceBefore - 3);

    const balanceAfter = getCustomerBalance(
      'cust_ramesh',
      next.debtTransactions,
    );
    expect(balanceAfter).toBe(balanceBefore + 1000);
  });

  it('rejects credit/unpaid billing for anonymous walk-in customers', () => {
    const initial = createDemoState();
    expect(() =>
      createInvoiceAndUpdateState(initial, {
        items: [{ productId: 'prod_milk', qty: 1 }],
        discount: 0,
        taxPercent: 0,
        amountPaid: 0,
        paymentMode: 'Credit',
      }),
    ).toThrow(/Select a customer/i);
  });

  it('records payments and manual adjustments in customer debt ledger', () => {
    let state = createDemoState();
    const before = getCustomerBalance('cust_khan', state.debtTransactions);
    expect(before).toBe(1150);

    state = recordCustomerDebtEntry(state, {
      customerId: 'cust_khan',
      type: 'payment',
      amount: 500,
      paymentMethod: 'UPI',
      note: 'Paid via GPay',
    });

    expect(getCustomerBalance('cust_khan', state.debtTransactions)).toBe(650);

    state = recordCustomerDebtEntry(state, {
      customerId: 'cust_khan',
      type: 'adjustment_sub',
      amount: 50,
      note: 'Rounding waiver',
    });

    expect(getCustomerBalance('cust_khan', state.debtTransactions)).toBe(600);
  });

  it('computes total outstanding debt and invoice profit accurately', () => {
    const state = createDemoState();
    // Ramesh: 750 - 250 = 500, Priya: 0, Khan: 1150 => Total = 1650
    expect(getTotalOutstandingDebt(state)).toBe(1650);

    const inv1 = state.invoices[0];
    // subtotal 1270 - discount 20 = 1250; cost = 2*410 + 2*128 = 1076; profit = 174
    expect(computeInvoiceProfit(inv1)).toBe(174);
  });

  it('validates exported backup JSON and rejects invalid backups', () => {
    const empty = createEmptyState({ shopName: 'Test Mart' });
    const serialized = JSON.stringify(empty);
    const restored = parseAndValidateBackup(serialized);
    expect(restored.settings.shopName).toBe('Test Mart');

    expect(() => parseAndValidateBackup('{bad json')).toThrow(/Invalid JSON/i);
    expect(() => parseAndValidateBackup('{"foo":1}')).toThrow(/missing required/i);
  });

  it('handles bulk pack units (box/bori/peti, 1 to 20 units per pack) in billing and stock', () => {
    const initial = createEmptyState();
    const biscuit = sanitizeProductInput({
      name: 'Biscuit Pack',
      sku: 'SNK-1',
      category: 'Snacks',
      unit: 'pcs',
      packUnit: 'box',
      unitsPerPack: 20,
      costPrice: 8,
      sellingPrice: 10,
      stock: 45,
      lowStockThreshold: 10,
    });
    initial.products.push(biscuit);

    expect(formatPackBreakdown(biscuit)).toBe('2 box + 5 pcs');

    // Sell 2 boxes (= 40 pcs)
    const { state: next, invoice } = createInvoiceAndUpdateState(initial, {
      items: [{ productId: biscuit.id, qty: 2, sellByPack: true }],
      discount: 0,
      taxPercent: 0,
      amountPaid: 400,
      paymentMode: 'Cash',
    });

    expect(invoice.items[0].unit).toBe('box');
    expect(invoice.items[0].qty).toBe(2);
    expect(invoice.items[0].unitPrice).toBe(200);
    expect(invoice.items[0].stockQty).toBe(40);
    expect(invoice.total).toBe(400);
    // Cost for 2 boxes = 2 * (20 * 8) = 320, profit = 80
    expect(computeInvoiceProfit(invoice)).toBe(80);
    expect(next.products[0].stock).toBe(5);
  });

  it('calculates profit or loss percentage and supports wholesale tier billing', () => {
    expect(computeProfitMargin(100, 125)).toEqual({
      amount: 25,
      percent: 25,
      status: 'profit',
    });
    expect(computeProfitMargin(100, 85)).toEqual({
      amount: -15,
      percent: -15,
      status: 'loss',
    });
    expect(computeProfitMargin(0, 50)).toEqual({
      amount: 50,
      percent: null,
      status: 'profit',
    });

    const initial = createEmptyState();
    const sugar = sanitizeProductInput({
      name: 'Sugar',
      sku: 'SGR-1',
      category: 'Groceries',
      subCategory: '  ',
      unit: 'kg',
      packUnit: 'bori',
      unitsPerPack: 20,
      costPrice: 40,
      sellingPrice: 48,
      wholesalePrice: 44,
      stock: 40,
      lowStockThreshold: 10,
    });
    expect(sugar.subCategory).toBeUndefined();

    const arhar = sanitizeProductInput({
      name: 'Toor / Arhar Dal (1 kg)',
      sku: 'DAL-1',
      category: 'Dal',
      subCategory: 'Arhar Dal',
      unit: 'kg',
      costPrice: 120,
      sellingPrice: 145,
      stock: 25,
      lowStockThreshold: 5,
    });
    expect(arhar.category).toBe('Dal');
    expect(arhar.subCategory).toBe('Arhar Dal');
    initial.products.push(sugar);

    const { invoice } = createInvoiceAndUpdateState(initial, {
      items: [
        {
          productId: sugar.id,
          qty: 1,
          sellByPack: true,
          priceTier: 'wholesale',
        },
      ],
      discount: 0,
      taxPercent: 0,
      amountPaid: 880,
      paymentMode: 'Cash',
    });

    expect(invoice.items[0].unit).toBe('bori');
    expect(invoice.items[0].unitPrice).toBe(880); // 44 * 20
    expect(invoice.items[0].stockQty).toBe(20);
    expect(computeInvoiceProfit(invoice)).toBe(80); // 880 - 40*20
  });

  it('validates optional MFD/expiry dates and sorts products by date, profit, and expiry', () => {
    const withDates = sanitizeProductInput({
      name: 'Curd Cup',
      sku: 'DRY-2',
      category: 'Dairy',
      unit: 'pcs',
      costPrice: 18,
      sellingPrice: 25,
      stock: 10,
      lowStockThreshold: 2,
      mfdDate: '2026-12-01',
      expiryDate: '2026-12-25',
    });
    expect(withDates.mfdDate).toBe('2026-12-01');
    expect(withDates.expiryDate).toBe('2026-12-25');

    const withoutDates = sanitizeProductInput({
      name: 'Steel Spoon',
      sku: 'UTN-1',
      category: 'Utensils',
      unit: 'pcs',
      costPrice: 20,
      sellingPrice: 40,
      stock: 15,
      lowStockThreshold: 3,
      mfdDate: '  ',
      expiryDate: '',
    });
    expect(withoutDates.mfdDate).toBeUndefined();
    expect(withoutDates.expiryDate).toBeUndefined();

    expect(() =>
      sanitizeProductInput({
        name: 'Bad Dates',
        sku: 'BAD-1',
        category: 'General',
        unit: 'pcs',
        costPrice: 10,
        sellingPrice: 12,
        stock: 1,
        lowStockThreshold: 1,
        mfdDate: '2026-12-20',
        expiryDate: '2026-12-10',
      }),
    ).toThrow(/Expiry date cannot be earlier/i);

    expect(getExpiryStatus('2026-12-18', '2026-12-19')?.status).toBe('expired');
    expect(getExpiryStatus('2026-12-25', '2026-12-19')).toEqual({
      status: 'soon',
      daysRemaining: 6,
    });
    expect(getExpiryStatus('2027-03-01', '2026-12-19')?.status).toBe('ok');

    const items = [
      {
        ...withDates,
        id: 'p_mid',
        costPrice: 18,
        sellingPrice: 25, // +7 profit (38.89%)
        updatedAt: '2026-12-10T10:00:00.000Z',
        expiryDate: '2026-12-30',
      },
      {
        ...withoutDates,
        id: 'p_high_profit',
        costPrice: 20,
        sellingPrice: 40, // +20 profit (100%)
        updatedAt: '2026-12-05T10:00:00.000Z',
      },
      {
        ...withDates,
        id: 'p_newest_loss',
        costPrice: 50,
        sellingPrice: 45, // -5 profit (-10%)
        updatedAt: '2026-12-19T10:00:00.000Z',
        expiryDate: '2026-12-21',
      },
    ];

    expect(sortProducts(items, 'date_desc').map((p) => p.id)).toEqual([
      'p_newest_loss',
      'p_mid',
      'p_high_profit',
    ]);
    expect(sortProducts(items, 'date_asc').map((p) => p.id)).toEqual([
      'p_high_profit',
      'p_mid',
      'p_newest_loss',
    ]);
    expect(sortProducts(items, 'profit_desc').map((p) => p.id)).toEqual([
      'p_high_profit',
      'p_mid',
      'p_newest_loss',
    ]);
    expect(sortProducts(items, 'profit_asc').map((p) => p.id)).toEqual([
      'p_newest_loss',
      'p_mid',
      'p_high_profit',
    ]);
    expect(sortProducts(items, 'expiry_asc').map((p) => p.id)).toEqual([
      'p_newest_loss',
      'p_mid',
      'p_high_profit',
    ]);
  });

  it('converts between Bori/Peti pack rate and per-unit rate cleanly', () => {
    // 1 bori = 25 kg at ₹1,200 => ₹48/kg
    expect(computeUnitRateFromPack(1200, 25)).toBe(48);
    expect(computePackRateFromUnit(48, 25)).toBe(1200);
    // 1 peti = 24 pcs at ₹350 => ₹14.58/pcs
    expect(computeUnitRateFromPack(350, 24)).toBe(14.58);
    // Guard against zero / negative divisor
    expect(computeUnitRateFromPack(500, 0)).toBe(0);
    expect(computePackRateFromUnit(50, 0)).toBe(0);

    // Exact per-peti wholesalePrice preserves ₹1,000/peti without rounding drift (24 * 41.67 = 1000.08)
    const state = createEmptyState();
    const petiProduct = sanitizeProductInput({
      name: 'Tea Peti',
      sku: 'TEA-24',
      category: 'Beverages',
      unit: 'pcs',
      packUnit: 'peti',
      unitsPerPack: 24,
      costPrice: 38,
      sellingPrice: 45,
      wholesalePackPrice: 1000,
      stock: 48,
      lowStockThreshold: 12,
    });
    expect(petiProduct.wholesalePackPrice).toBe(1000);
    expect(petiProduct.wholesalePrice).toBe(41.67);

    state.products.push(petiProduct);
    const { invoice } = createInvoiceAndUpdateState(state, {
      items: [
        {
          productId: petiProduct.id,
          qty: 1,
          sellByPack: true,
          priceTier: 'wholesale',
        },
      ],
      discount: 0,
      taxPercent: 0,
      amountPaid: 1000,
      paymentMode: 'Cash',
    });
    expect(invoice.items[0].unitPrice).toBe(1000);
    expect(invoice.total).toBe(1000);
  });

  it('validates assets/liabilities records and computes shop net capital', () => {
    const asset = sanitizeMoneyRecordInput({
      type: 'asset',
      title: 'Shop Opening Investment',
      category: 'Capital / Investment',
      amount: 50000,
      date: '2026-12-01',
      notes: 'Initial cash',
    });
    expect(asset.type).toBe('asset');
    expect(asset.amount).toBe(50000);

    const liability = sanitizeMoneyRecordInput({
      type: 'liability',
      title: 'Wholesaler Credit',
      category: 'Supplier Payable',
      amount: 12000,
      date: '2026-12-10',
      notes: '',
    });
    expect(liability.type).toBe('liability');

    expect(() =>
      sanitizeMoneyRecordInput({
        type: 'asset',
        title: '  ',
        category: 'Cash',
        amount: 100,
        date: '2026-12-10',
        notes: '',
      }),
    ).toThrow(/Title is required/i);

    expect(() =>
      sanitizeMoneyRecordInput({
        type: 'liability',
        title: 'Loan',
        category: 'Loan',
        amount: -50,
        date: '2026-12-10',
        notes: '',
      }),
    ).toThrow(/zero or greater/i);

    const state = createEmptyState();
    state.products.push(
      sanitizeProductInput({
        name: 'Rice',
        sku: 'R-1',
        category: 'Groceries',
        unit: 'kg',
        costPrice: 50,
        sellingPrice: 60,
        stock: 20, // stock cost = 1000, retail = 1200
        lowStockThreshold: 5,
      }),
    );
    state.customers.push({
      id: 'c1',
      name: 'Customer',
      phone: '',
      address: '',
      notes: '',
      creditLimit: 0,
      createdAt: new Date().toISOString(),
    });
    state.debtTransactions.push({
      id: 'tx1',
      customerId: 'c1',
      type: 'adjustment_add',
      amount: 500,
      note: 'Udhar',
      createdAt: new Date().toISOString(),
    });
    state.moneyRecords.push(asset, liability);

    const summary = computeFinancialSummary(state);
    expect(summary.stockCostValue).toBe(1000);
    expect(summary.stockRetailValue).toBe(1200);
    expect(summary.customerReceivables).toBe(500);
    expect(summary.totalAssets).toBe(50000);
    expect(summary.totalLiabilities).toBe(12000);
    expect(summary.grossBusinessValue).toBe(51500);
    expect(summary.netShopCapital).toBe(39500);
  });

  it('computes 1-bori/peti stock progress bar (100% at >= 1 pack, partial empty below)', () => {
    const base = sanitizeProductInput({
      name: 'Chana Dal',
      sku: 'DAL-25',
      category: 'Dal',
      unit: 'kg',
      packUnit: 'bori',
      unitsPerPack: 25,
      costPrice: 80,
      sellingPrice: 95,
      stock: 30,
      lowStockThreshold: 5,
    });

    // >= 1 bori (25 kg) -> 100%
    expect(getStockPackProgress(base)).toEqual({
      percent: 100,
      isBelowOnePack: false,
      label: '100% (>= 1 bori)',
    });
    expect(getStockPackProgress({ ...base, stock: 25 }).percent).toBe(100);

    // < 1 bori -> proportional fill (rest empty)
    expect(getStockPackProgress({ ...base, stock: 12.5 })).toEqual({
      percent: 50,
      isBelowOnePack: true,
      label: '50% of 1 bori',
    });
    expect(getStockPackProgress({ ...base, stock: 5 }).percent).toBe(20);

    // 0 stock -> 0% empty
    expect(getStockPackProgress({ ...base, stock: 0 })).toEqual({
      percent: 0,
      isBelowOnePack: true,
      label: '0% (Out)',
    });
  });

  it('handles 3-tier packaging (1 peti = 40 bundles x 50 pcs = 2000 pcs) in stock and billing', () => {
    // Bru Glass: 1 peti = 2000 pcs (40 bundles x 50 pcs), buy peti = 900 (0.45/pcs), sell bundle = 25 (0.50/pcs), WS peti = 940
    const bru = sanitizeProductInput({
      name: 'Bru Glass',
      sku: 'BRU-1',
      category: 'Beverages',
      unit: 'pcs',
      bundleUnit: 'bundle',
      unitsPerBundle: 50,
      bundlePrice: 25,
      packUnit: 'peti',
      unitsPerPack: 2000,
      costPrice: computeUnitRateFromPack(900, 2000),
      sellingPrice: 0, // auto-derived from 25 / 50 = 0.50
      wholesalePackPrice: 940,
      stock: 2000,
      lowStockThreshold: 200,
    });

    expect(bru.sellingPrice).toBe(0.5);
    expect(bru.costPrice).toBe(0.45);
    expect(bru.bundlePrice).toBe(25);
    expect(bru.wholesalePackPrice).toBe(940);
    expect(formatPackBreakdown(bru)).toBe('1 peti');
    expect(formatPackBreakdown({ ...bru, stock: 2075 })).toBe(
      '1 peti + 1 bundle + 25 pcs',
    );
    expect(formatPackBreakdown({ ...bru, stock: 150 })).toBe('3 bundle');

    // Retail profit on 1 bundle (25 vs 22.50 cost) = +11.11%
    const bundleCost = computePackRateFromUnit(bru.costPrice, 50);
    expect(bundleCost).toBe(22.5);
    expect(computeProfitMargin(bundleCost, bru.bundlePrice!).percent).toBe(
      11.11,
    );
    // Wholesale profit on 1 peti (940 vs 900 cost) = +4.44%
    expect(
      computeProfitMargin(computePackRateFromUnit(bru.costPrice, 2000), 940)
        .percent,
    ).toBe(4.44);

    // Sell 1 bundle -> ₹25, deducts 50 pcs
    const state1 = createEmptyState();
    state1.products.push(bru);
    const { state: afterBundle, invoice: bundleInv } =
      createInvoiceAndUpdateState(state1, {
        items: [{ productId: bru.id, qty: 1, sellUnit: 'bundle' }],
        discount: 0,
        taxPercent: 0,
        amountPaid: 25,
        paymentMode: 'Cash',
      });
    expect(bundleInv.items[0].unit).toBe('bundle');
    expect(bundleInv.items[0].unitPrice).toBe(25);
    expect(bundleInv.items[0].stockQty).toBe(50);
    expect(afterBundle.products[0].stock).toBe(1950);
    expect(formatPackBreakdown(afterBundle.products[0])).toBe('39 bundle');

    // Sell 1 peti wholesale -> ₹940, deducts 2000 pcs
    const state2 = createEmptyState();
    state2.products.push(bru);
    const { state: afterPeti, invoice: petiInv } = createInvoiceAndUpdateState(
      state2,
      {
        items: [
          {
            productId: bru.id,
            qty: 1,
            sellUnit: 'pack',
            priceTier: 'wholesale',
          },
        ],
        discount: 0,
        taxPercent: 0,
        amountPaid: 940,
        paymentMode: 'Cash',
      },
    );
    expect(petiInv.items[0].unit).toBe('peti');
    expect(petiInv.items[0].unitPrice).toBe(940);
    expect(petiInv.items[0].stockQty).toBe(2000);
    expect(petiInv.total).toBe(940);
    expect(afterPeti.products[0].stock).toBe(0);
  });

  it('auto-divides total stock quantity into bundles and formats total bundle summary', () => {
    const unitsPerBundle = computeUnitsPerGroupFromStock(2000, 40);
    expect(unitsPerBundle).toBe(50);
    expect(
      formatBundleDivisionSummary({
        totalStock: 2000,
        unitsPerBundle,
        unitLabel: 'pcs',
        bundleLabel: 'bundle',
      }),
    ).toBe('40 bundle × 50 pcs = 2000 pcs');

    expect(
      formatBundleDivisionSummary({
        totalStock: 2000,
        unitsPerBundle,
        unitLabel: 'pcs',
        bundleLabel: 'bundle',
        packLabel: 'peti',
        bundlesPerPack: 40,
      }),
    ).toBe('1 peti = 40 bundle × 50 pcs = 2000 pcs');

    expect(
      formatBundleDivisionSummary({
        totalStock: 2025,
        unitsPerBundle: 50,
        unitLabel: 'pcs',
        bundleLabel: 'bundle',
      }),
    ).toBe('40 bundle × 50 pcs + 25 pcs = 2025 pcs');

    expect(computeUnitsPerGroupFromStock(0, 40)).toBe(0);
    expect(computeUnitsPerGroupFromStock(2000, 0)).toBe(0);
  });

  it('aggregates category-wise inventory value, margin, and stock health status', () => {
    const prodA = sanitizeProductInput({
      name: 'Arhar Dal',
      sku: 'DAL-1',
      category: 'Dal',
      unit: 'kg',
      costPrice: 100,
      sellingPrice: 120,
      stock: 10,
      lowStockThreshold: 5,
    });
    const prodB = sanitizeProductInput({
      name: 'Moong Dal',
      sku: 'DAL-2',
      category: 'Dal',
      unit: 'kg',
      costPrice: 90,
      sellingPrice: 110,
      stock: 3,
      lowStockThreshold: 5,
    });
    const bru = sanitizeProductInput({
      name: 'Bru Glass',
      sku: 'BRU-1',
      category: 'Beverages',
      unit: 'pcs',
      bundleUnit: 'bundle',
      unitsPerBundle: 50,
      bundlePrice: 25,
      costPrice: 0.45,
      sellingPrice: 0.5,
      stock: 2000,
      lowStockThreshold: 200,
    });
    const emptySnack = sanitizeProductInput({
      name: 'Chips',
      sku: 'SNK-1',
      category: 'Snacks',
      unit: 'pack',
      costPrice: 8,
      sellingPrice: 10,
      stock: 0,
      lowStockThreshold: 10,
    });

    const summary = computeCategoryInventoryAnalytics([
      prodA,
      prodB,
      bru,
      emptySnack,
    ]);
    expect(summary.map((c) => c.category)).toEqual(['Dal', 'Beverages', 'Snacks']);

    const dal = summary[0];
    expect(dal.itemCount).toBe(2);
    expect(dal.costValue).toBe(1270);
    expect(dal.retailValue).toBe(1530);
    expect(dal.expectedProfit).toBe(260);
    expect(dal.profitPercent).toBe(20.47);
    expect(dal.healthyCount).toBe(1);
    expect(dal.lowCount).toBe(1);
    expect(dal.outCount).toBe(0);

    const bev = summary[1];
    expect(bev.costValue).toBe(900);
    expect(bev.retailValue).toBe(1000);
    expect(bev.profitPercent).toBe(11.11);
    expect(bev.healthyCount).toBe(1);

    const snacks = summary[2];
    expect(snacks.outCount).toBe(1);
    expect(snacks.retailValue).toBe(0);
  });

  it('shows 30/100 division and 100% stock analysis tracker for partial bori (1 bori = 100 pack, 30 pack in stock)', () => {
    const spoon = sanitizeProductInput({
      name: 'Spoon',
      sku: 'SPN-1',
      category: 'Cutlery',
      unit: 'pack',
      packUnit: 'bori',
      unitsPerPack: 100,
      costPrice: 10,
      sellingPrice: 15,
      stock: 30,
      lowStockThreshold: 20,
    });

    expect(getStockPackProgress(spoon)).toEqual({
      percent: 30,
      isBelowOnePack: true,
      label: '30% of 1 bori',
    });

    const div30 = getStockDivisionDisplay(spoon);
    expect(div30).toEqual({
      badgeText: '30/100 pack',
      fraction: '30/100',
      containerUnit: 'bori',
      containerCapacity: 100,
      percent: 30,
      remainingToFull: 70,
      summaryText: '30/100 pack (30% of 1 bori · 70 pack needed for 1 full bori)',
    });

    // 100/100 pack (1 full bori) -> 100%
    expect(getStockDivisionDisplay({ ...spoon, stock: 100 })).toMatchObject({
      badgeText: '100/100 pack',
      percent: 100,
      remainingToFull: 0,
    });

    // 130 pack -> 1 bori + 30/100 pack, 100%
    expect(getStockDivisionDisplay({ ...spoon, stock: 130 })).toMatchObject({
      badgeText: '1 bori + 30/100 pack',
      fraction: '1 bori + 30/100',
      percent: 100,
    });

    // 0 pack -> 0/100 pack, 0%
    expect(getStockDivisionDisplay({ ...spoon, stock: 0 })).toMatchObject({
      badgeText: '0/100 pack',
      percent: 0,
      remainingToFull: 100,
    });

    // Bundle-only product (20/50 pcs -> 40%)
    const bundleItem = sanitizeProductInput({
      name: 'Candy',
      sku: 'CND-1',
      category: 'Snacks',
      unit: 'pcs',
      bundleUnit: 'bundle',
      unitsPerBundle: 50,
      bundlePrice: 25,
      costPrice: 0.4,
      sellingPrice: 0.5,
      stock: 20,
      lowStockThreshold: 10,
    });
    expect(getStockPackProgress(bundleItem)).toEqual({
      percent: 40,
      isBelowOnePack: true,
      label: '40% of 1 bundle',
    });
    expect(getStockDivisionDisplay(bundleItem)).toMatchObject({
      badgeText: '20/50 pcs',
      percent: 40,
      remainingToFull: 30,
    });
  });
});
