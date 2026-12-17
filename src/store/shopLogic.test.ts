import { describe, expect, it } from 'vitest';
import {
  calculateCheckoutTotals,
  computeInvoiceProfit,
  createDemoState,
  createEmptyState,
  createInvoiceAndUpdateState,
  getCustomerBalance,
  getTotalOutstandingDebt,
  parseAndValidateBackup,
  recordCustomerDebtEntry,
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
});
