import { useState } from 'react';
import { Check, Copy, Download, Printer, X } from 'lucide-react';
import { Invoice, ShopSettings } from '../types/shop';
import { formatCurrency } from '../store/shopLogic';

interface ReceiptModalProps {
  invoice: Invoice;
  settings: ShopSettings;
  onClose: () => void;
}

export function ReceiptModal({
  invoice,
  settings,
  onClose,
}: ReceiptModalProps) {
  const [copied, setCopied] = useState(false);
  const sym = settings.currencySymbol;

  const handleCopySummary = async () => {
    const lines = [
      `${settings.shopName} — Bill ${invoice.invoiceNumber}`,
      `Date: ${new Date(invoice.createdAt).toLocaleString()}`,
      `Customer: ${invoice.customerName}`,
      ...invoice.items.map(
        (it) =>
          `• ${it.name} x${it.qty} ${it.unit} = ${formatCurrency(it.lineTotal, sym)}`,
      ),
      `Total: ${formatCurrency(invoice.total, sym)}`,
      `Paid (${invoice.paymentMode}): ${formatCurrency(invoice.amountPaid, sym)}`,
      invoice.amountDue > 0
        ? `Balance Due (Udhar): ${formatCurrency(invoice.amountDue, sym)}`
        : 'Status: Paid in full',
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 460 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header no-print">
          <h3 className="modal-title">Bill Receipt — {invoice.invoiceNumber}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="receipt-sheet printable-area">
            <div style={{ textAlign: 'center', marginBottom: 14 }}>
              <div style={{ fontSize: 17, fontWeight: 700 }}>
                {settings.shopName}
              </div>
              {settings.shopAddress && (
                <div style={{ color: '#475569', fontSize: 12 }}>
                  {settings.shopAddress}
                </div>
              )}
              {settings.shopPhone && (
                <div style={{ color: '#475569', fontSize: 12 }}>
                  Tel: {settings.shopPhone}
                </div>
              )}
            </div>

            <div
              style={{
                borderTop: '1px dashed #cbd5e1',
                borderBottom: '1px dashed #cbd5e1',
                padding: '8px 0',
                marginBottom: 12,
                display: 'flex',
                justifyContent: 'space-between',
                gap: 8,
                fontSize: 12,
              }}
            >
              <div>
                <div>
                  <strong>Bill:</strong> {invoice.invoiceNumber}
                </div>
                <div>
                  <strong>Customer:</strong> {invoice.customerName}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div>
                  {new Date(invoice.createdAt).toLocaleDateString()}
                </div>
                <div style={{ color: '#64748b' }}>
                  {new Date(invoice.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
            </div>

            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 12.5,
                marginBottom: 12,
              }}
            >
              <thead>
                <tr
                  style={{
                    borderBottom: '1px solid #cbd5e1',
                    color: '#475569',
                  }}
                >
                  <th style={{ textAlign: 'left', padding: '5px 0' }}>Item</th>
                  <th style={{ textAlign: 'right', padding: '5px 4px' }}>
                    Qty
                  </th>
                  <th style={{ textAlign: 'right', padding: '5px 4px' }}>
                    Rate
                  </th>
                  <th style={{ textAlign: 'right', padding: '5px 0' }}>
                    Amt
                  </th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((item, idx) => (
                  <tr
                    key={`${item.productId}_${idx}`}
                    style={{ borderBottom: '1px solid #f1f5f9' }}
                  >
                    <td style={{ padding: '6px 0' }}>{item.name}</td>
                    <td
                      className="tabular"
                      style={{ textAlign: 'right', padding: '6px 4px' }}
                    >
                      {item.qty}
                    </td>
                    <td
                      className="tabular"
                      style={{ textAlign: 'right', padding: '6px 4px' }}
                    >
                      {formatCurrency(item.unitPrice, sym)}
                    </td>
                    <td
                      className="tabular"
                      style={{
                        textAlign: 'right',
                        padding: '6px 0',
                        fontWeight: 600,
                      }}
                    >
                      {formatCurrency(item.lineTotal, sym)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div
              style={{
                borderTop: '1px dashed #cbd5e1',
                paddingTop: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal</span>
                <span className="tabular">
                  {formatCurrency(invoice.subtotal, sym)}
                </span>
              </div>
              {invoice.discount > 0 && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    color: '#15803d',
                  }}
                >
                  <span>Discount</span>
                  <span className="tabular">
                    -{formatCurrency(invoice.discount, sym)}
                  </span>
                </div>
              )}
              {invoice.taxAmount > 0 && (
                <div
                  style={{ display: 'flex', justifyContent: 'space-between' }}
                >
                  <span>
                    {settings.taxLabel || 'Tax'} ({invoice.taxPercent}%)
                  </span>
                  <span className="tabular">
                    {formatCurrency(invoice.taxAmount, sym)}
                  </span>
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 15,
                  fontWeight: 700,
                  borderTop: '1px solid #cbd5e1',
                  paddingTop: 6,
                  marginTop: 4,
                }}
              >
                <span>Grand Total</span>
                <span className="tabular">
                  {formatCurrency(invoice.total, sym)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Paid ({invoice.paymentMode})</span>
                <span className="tabular">
                  {formatCurrency(invoice.amountPaid, sym)}
                </span>
              </div>
              {invoice.amountDue > 0 && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    color: '#dc2626',
                    fontWeight: 700,
                  }}
                >
                  <span>Balance Due (Khata)</span>
                  <span className="tabular">
                    {formatCurrency(invoice.amountDue, sym)}
                  </span>
                </div>
              )}
            </div>

            {invoice.note && (
              <div
                style={{
                  marginTop: 10,
                  fontSize: 11.5,
                  color: '#475569',
                  background: '#f8fafc',
                  padding: '6px 8px',
                  borderRadius: 5,
                }}
              >
                Note: {invoice.note}
              </div>
            )}

            {settings.receiptFooter && (
              <div
                style={{
                  textAlign: 'center',
                  marginTop: 14,
                  paddingTop: 10,
                  borderTop: '1px dashed #cbd5e1',
                  fontSize: 11.5,
                  color: '#64748b',
                }}
              >
                {settings.receiptFooter}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer no-print">
          <button className="btn" onClick={handleCopySummary}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied' : 'Copy Text'}
          </button>
          <button
            className="btn"
            onClick={async () => {
              const { downloadInvoicePdf } = await import('../utils/pdfExport');
              downloadInvoicePdf(invoice, settings);
            }}
          >
            <Download size={15} />
            Download PDF
          </button>
          <button className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={15} />
            Print Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
