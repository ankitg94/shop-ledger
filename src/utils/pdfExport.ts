import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Customer,
  DebtTransaction,
  Invoice,
  MoneyRecord,
  Product,
  ShopSettings,
} from '../types/shop';
import type { FinancialSummary } from '../store/shopLogic';
import {
  computeProfitMargin,
  formatCurrency,
  formatPackBreakdown,
  roundMoney,
} from '../store/shopLogic';

function pdfSymbol(symbol: string): string {
  if (symbol === '₹') return 'Rs. ';
  if (symbol === '€') return 'EUR ';
  return symbol;
}

function money(amount: number, symbol: string): string {
  return formatCurrency(amount, pdfSymbol(symbol));
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function slugify(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'customer'
  );
}

function addShopHeader(
  doc: jsPDF,
  settings: ShopSettings,
  reportTitle: string,
  subtitle?: string,
): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.shopName || 'ShopLedger', 14, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  const contactParts = [settings.shopAddress, settings.shopPhone].filter(
    Boolean,
  );
  if (contactParts.length > 0) {
    doc.text(contactParts.join('  |  '), 14, 24);
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(14, 28, 196, 28);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 118, 110);
  doc.text(reportTitle, 14, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    subtitle ?? `Generated: ${new Date().toLocaleString()}`,
    14,
    41.5,
  );

  return 47;
}

export function downloadInvoicePdf(
  invoice: Invoice,
  settings: ShopSettings,
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const sym = settings.currencySymbol;
  let y = addShopHeader(
    doc,
    settings,
    `Bill Receipt — ${invoice.invoiceNumber}`,
    `Date: ${new Date(invoice.createdAt).toLocaleString()}   |   Customer: ${invoice.customerName}`,
  );

  autoTable(doc, {
    startY: y,
    head: [['Item', 'Qty', 'Unit', 'Rate', 'Amount']],
    body: invoice.items.map((it) => [
      it.name,
      String(it.qty),
      it.unit,
      money(it.unitPrice, sym),
      money(it.lineTotal, sym),
    ]),
    styles: { fontSize: 9.5, cellPadding: 3 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    columnStyles: {
      1: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const finalY =
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? y + 20;
  y = finalY + 8;

  const summaryRows: Array<[string, string, boolean?]> = [
    ['Subtotal:', money(invoice.subtotal, sym)],
  ];
  if (invoice.discount > 0) {
    summaryRows.push(['Discount:', `-${money(invoice.discount, sym)}`]);
  }
  if (invoice.taxAmount > 0) {
    summaryRows.push([
      `${settings.taxLabel || 'Tax'} (${invoice.taxPercent}%):`,
      money(invoice.taxAmount, sym),
    ]);
  }
  summaryRows.push(['Grand Total:', money(invoice.total, sym), true]);
  summaryRows.push([
    `Paid (${invoice.paymentMode}):`,
    money(invoice.amountPaid, sym),
  ]);
  if (invoice.amountDue > 0) {
    summaryRows.push([
      'Balance Due (Khata):',
      money(invoice.amountDue, sym),
      true,
    ]);
  }

  for (const [label, val, bold] of summaryRows) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 11 : 9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(label, 128, y);
    doc.text(val, 196, y, { align: 'right' });
    y += 6;
  }

  if (invoice.note) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(`Note: ${invoice.note}`, 14, y + 4);
  }

  if (settings.receiptFooter) {
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(settings.receiptFooter, 105, y + 14, { align: 'center' });
  }

  doc.save(`${invoice.invoiceNumber}.pdf`);
}

export function downloadBillingReportPdf(
  invoices: Invoice[],
  settings: ShopSettings,
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const sym = settings.currencySymbol;

  const totalBilled = roundMoney(invoices.reduce((s, i) => s + i.total, 0));
  const totalPaid = roundMoney(invoices.reduce((s, i) => s + i.amountPaid, 0));
  const totalDue = roundMoney(invoices.reduce((s, i) => s + i.amountDue, 0));

  const y = addShopHeader(
    doc,
    settings,
    `Billing Report (${invoices.length} bills)`,
    `Total: ${money(totalBilled, sym)}  |  Paid: ${money(totalPaid, sym)}  |  Due: ${money(totalDue, sym)}`,
  );

  autoTable(doc, {
    startY: y,
    head: [['Bill #', 'Date', 'Customer', 'Mode', 'Total', 'Paid', 'Due', 'Status']],
    body: invoices.map((inv) => [
      inv.invoiceNumber,
      new Date(inv.createdAt).toLocaleDateString(),
      inv.customerName,
      inv.paymentMode,
      money(inv.total, sym),
      money(inv.amountPaid, sym),
      money(inv.amountDue, sym),
      inv.status.toUpperCase(),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
    },
  });

  doc.save(`billing-report-${todayStamp()}.pdf`);
}

export function downloadInventoryPdf(
  products: Product[],
  settings: ShopSettings,
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const sym = settings.currencySymbol;

  let totalCost = 0;
  let totalRetail = 0;
  for (const p of products) {
    const qty = Math.max(0, p.stock);
    totalCost += qty * p.costPrice;
    totalRetail += qty * p.sellingPrice;
  }

  const y = addShopHeader(
    doc,
    settings,
    `Inventory Stock Report (${products.length} items)`,
    `Stock Cost Value: ${money(roundMoney(totalCost), sym)}  |  Retail Value: ${money(roundMoney(totalRetail), sym)}`,
  );

  autoTable(doc, {
    startY: y,
    head: [
      [
        'SKU',
        'Product',
        'Category',
        'MFD / Exp',
        'Cost',
        'Retail / WS',
        'Profit / Loss %',
        'Stock',
        'Stock Value',
        'Status',
      ],
    ],
    body: products.map((p) => {
      const status =
        p.stock <= 0
          ? 'OUT'
          : p.stock <= p.lowStockThreshold
            ? 'LOW'
            : 'OK';
      const packInfo = formatPackBreakdown(p);
      const posQty = Math.max(0, p.stock);
      const retailVal = roundMoney(posQty * p.sellingPrice);
      const costVal = roundMoney(posQty * p.costPrice);
      const rInfo = computeProfitMargin(p.costPrice, p.sellingPrice);
      const rPct = rInfo.percent !== null ? ` (${rInfo.percent}%)` : '';
      const priceText =
        p.wholesalePrice !== undefined
          ? `${money(p.sellingPrice, sym)}\nWS: ${money(p.wholesalePrice, sym)}`
          : money(p.sellingPrice, sym);
      const dateParts: string[] = [];
      if (p.mfdDate) dateParts.push(`MFD: ${p.mfdDate}`);
      if (p.expiryDate) dateParts.push(`Exp: ${p.expiryDate}`);
      return [
        p.sku || '-',
        p.name,
        p.subCategory ? `${p.category}\n(${p.subCategory})` : p.category,
        dateParts.length > 0 ? dateParts.join('\n') : '-',
        money(p.costPrice, sym),
        priceText,
        `${rInfo.amount > 0 ? '+' : ''}${money(rInfo.amount, sym)}${rPct}`,
        packInfo ? `${p.stock} ${p.unit} (${packInfo})` : `${p.stock} ${p.unit}`,
        `${money(retailVal, sym)}\n(Cost: ${money(costVal, sym)})`,
        status,
      ];
    }),
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
    },
  });

  doc.save(`inventory-report-${todayStamp()}.pdf`);
}

export function downloadCustomerLedgerPdf(
  customer: Customer,
  rows: Array<{ tx: DebtTransaction; runningBalance: number }>,
  currentBalance: number,
  settings: ShopSettings,
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const sym = settings.currencySymbol;

  const balanceText =
    currentBalance > 0
      ? `Pending Due: ${money(currentBalance, sym)}`
      : currentBalance < 0
        ? `Advance: ${money(Math.abs(currentBalance), sym)}`
        : 'Account Settled (0)';

  const y = addShopHeader(
    doc,
    settings,
    `Khata Ledger — ${customer.name}`,
    `${customer.phone ? `Phone: ${customer.phone}  |  ` : ''}${balanceText}`,
  );

  autoTable(doc, {
    startY: y,
    head: [['Date', 'Type & Note', 'Given (+)', 'Received (-)', 'Balance']],
    body: rows.map(({ tx, runningBalance }) => {
      const isDebit =
        tx.type === 'credit_sale' || tx.type === 'adjustment_add';
      const label =
        tx.type === 'credit_sale'
          ? `Credit Bill${tx.invoiceNumber ? ` (${tx.invoiceNumber})` : ''}`
          : tx.type === 'payment'
            ? `Paid (${tx.paymentMethod ?? 'Cash'})`
            : tx.type === 'adjustment_add'
              ? 'Manual Udhar'
              : 'Waiver / Adj';
      return [
        new Date(tx.createdAt).toLocaleDateString(),
        tx.note ? `${label} — ${tx.note}` : label,
        isDebit ? money(tx.amount, sym) : '-',
        !isDebit ? money(tx.amount, sym) : '-',
        money(runningBalance, sym),
      ];
    }),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
  });

  doc.save(`khata-${slugify(customer.name)}-${todayStamp()}.pdf`);
}

export function downloadAllDebtSummaryPdf(
  rows: Array<{ customer: Customer; balance: number }>,
  totalOutstanding: number,
  settings: ShopSettings,
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const sym = settings.currencySymbol;

  const y = addShopHeader(
    doc,
    settings,
    `All Customer Dues / Khata Summary (${rows.length} accounts)`,
    `Total Receivable (Udhar): ${money(totalOutstanding, sym)}`,
  );

  autoTable(doc, {
    startY: y,
    head: [['Customer', 'Phone', 'Address', 'Balance', 'Status']],
    body: rows.map(({ customer, balance }) => [
      customer.name,
      customer.phone || '-',
      customer.address || '-',
      money(Math.abs(balance), sym),
      balance > 0 ? 'DUE' : balance < 0 ? 'ADVANCE' : 'SETTLED',
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    columnStyles: {
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  doc.save(`all-customer-dues-${todayStamp()}.pdf`);
}

export function downloadMoneyLedgerPdf(
  records: MoneyRecord[],
  summary: FinancialSummary,
  settings: ShopSettings,
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const sym = settings.currencySymbol;

  const y = addShopHeader(
    doc,
    settings,
    `Shop Money & Balance Sheet (${records.length} records)`,
    `Stock Cost: ${money(summary.stockCostValue, sym)}  |  Udhar Due: ${money(summary.customerReceivables, sym)}  |  Assets: ${money(summary.totalAssets, sym)}  |  Liabilities: ${money(summary.totalLiabilities, sym)}  |  Net Capital: ${money(summary.netShopCapital, sym)}`,
  );

  autoTable(doc, {
    startY: y,
    head: [['Date', 'Type', 'Title', 'Category', 'Notes', 'Amount']],
    body: records.map((r) => [
      r.date,
      r.type === 'asset' ? 'ASSET' : 'LIABILITY',
      r.title,
      r.category,
      r.notes || '-',
      `${r.type === 'asset' ? '+' : '-'}${money(r.amount, sym)}`,
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    columnStyles: {
      5: { halign: 'right', fontStyle: 'bold' },
    },
  });

  doc.save(`shop-assets-liabilities-${todayStamp()}.pdf`);
}
