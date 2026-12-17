import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Edit3,
  MessageSquare,
  Phone,
  Plus,
  Receipt,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useShop } from '../store/ShopContext';
import {
  formatCurrency,
  getCustomerBalance,
  getTotalOutstandingDebt,
  roundMoney,
} from '../store/shopLogic';
import { Customer, Invoice, PaymentMethod } from '../types/shop';
import { ReceiptModal } from '../components/ReceiptModal';

export function DebtLedgerPage() {
  const {
    state,
    addOrUpdateCustomer,
    deleteCustomer,
    addDebtEntry,
  } = useShop();
  const sym = state.settings.currencySymbol;

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'owing' | 'settled'>('all');
  const [selectedId, setSelectedId] = useState<string>(
    () => state.customers[0]?.id ?? '',
  );

  // Customer add/edit modal
  const [customerModal, setCustomerModal] = useState<{
    open: boolean;
    editing?: Customer;
  }>({ open: false });
  const [custForm, setCustForm] = useState({
    name: '',
    phone: '',
    address: '',
    notes: '',
    creditLimit: '',
  });

  // Debt entry modal
  const [entryModal, setEntryModal] = useState<{
    open: boolean;
    type: 'payment' | 'adjustment_add' | 'adjustment_sub';
  }>({ open: false, type: 'payment' });
  const [entryAmount, setEntryAmount] = useState('');
  const [entryMethod, setEntryMethod] = useState<PaymentMethod>('Cash');
  const [entryNote, setEntryNote] = useState('');
  const [entryError, setEntryError] = useState<string | null>(null);

  const [copiedReminder, setCopiedReminder] = useState(false);
  const [receiptInvoice, setReceiptInvoice] = useState<Invoice | null>(null);

  const customerBalances = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of state.customers) {
      map.set(c.id, getCustomerBalance(c.id, state.debtTransactions));
    }
    return map;
  }, [state.customers, state.debtTransactions]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.customers
      .filter((c) => {
        const bal = customerBalances.get(c.id) ?? 0;
        if (filter === 'owing' && bal <= 0) return false;
        if (filter === 'settled' && bal > 0) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const balB = customerBalances.get(b.id) ?? 0;
        const balA = customerBalances.get(a.id) ?? 0;
        return balB - balA;
      });
  }, [state.customers, customerBalances, search, filter]);

  const selectedCustomer = useMemo(
    () =>
      state.customers.find((c) => c.id === selectedId) ??
      filteredCustomers[0] ??
      null,
    [state.customers, selectedId, filteredCustomers],
  );

  const selectedBalance = selectedCustomer
    ? (customerBalances.get(selectedCustomer.id) ?? 0)
    : 0;

  // Chronological transactions with running balance for selected customer
  const customerLedgerRows = useMemo(() => {
    if (!selectedCustomer) return [];
    const chronological = state.debtTransactions
      .filter((tx) => tx.customerId === selectedCustomer.id)
      .slice()
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      );

    let running = 0;
    const withBalance = chronological.map((tx) => {
      if (tx.type === 'credit_sale' || tx.type === 'adjustment_add') {
        running = roundMoney(running + tx.amount);
      } else {
        running = roundMoney(running - tx.amount);
      }
      return { tx, runningBalance: running };
    });

    return withBalance.reverse();
  }, [selectedCustomer, state.debtTransactions]);

  const totalOutstanding = useMemo(
    () => getTotalOutstandingDebt(state),
    [state],
  );
  const owingCount = useMemo(
    () =>
      state.customers.filter((c) => (customerBalances.get(c.id) ?? 0) > 0)
        .length,
    [state.customers, customerBalances],
  );
  const totalCollected = useMemo(
    () =>
      roundMoney(
        state.debtTransactions
          .filter((tx) => tx.type === 'payment')
          .reduce((sum, tx) => sum + tx.amount, 0),
      ),
    [state.debtTransactions],
  );

  const openNewCustomerModal = () => {
    setCustForm({
      name: '',
      phone: '',
      address: '',
      notes: '',
      creditLimit: '5000',
    });
    setCustomerModal({ open: true });
  };

  const openEditCustomerModal = (customer: Customer) => {
    setCustForm({
      name: customer.name,
      phone: customer.phone,
      address: customer.address,
      notes: customer.notes,
      creditLimit: customer.creditLimit ? String(customer.creditLimit) : '',
    });
    setCustomerModal({ open: true, editing: customer });
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custForm.name.trim()) return;
    const saved = await addOrUpdateCustomer({
      id: customerModal.editing?.id,
      name: custForm.name,
      phone: custForm.phone,
      address: custForm.address,
      notes: custForm.notes,
      creditLimit: Number(custForm.creditLimit) || 0,
    });
    setSelectedId(saved.id);
    setCustomerModal({ open: false });
  };

  const openDebtModal = (
    type: 'payment' | 'adjustment_add' | 'adjustment_sub',
  ) => {
    setEntryError(null);
    setEntryAmount(
      type === 'payment' && selectedBalance > 0 ? String(selectedBalance) : '',
    );
    setEntryMethod('Cash');
    setEntryNote('');
    setEntryModal({ open: true, type });
  };

  const handleSaveDebtEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    setEntryError(null);
    try {
      await addDebtEntry({
        customerId: selectedCustomer.id,
        type: entryModal.type,
        amount: Number(entryAmount),
        paymentMethod: entryMethod,
        note: entryNote,
      });
      setEntryModal({ open: false, type: 'payment' });
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : 'Invalid entry.');
    }
  };

  const buildReminderText = (customer: Customer, balance: number) => {
    return `Hello ${customer.name}, this is a gentle reminder from ${state.settings.shopName}. Your current pending balance (Khata) is ${formatCurrency(balance, sym)}. Kindly pay at your convenience. Thank you!`;
  };

  const handleCopyReminder = async () => {
    if (!selectedCustomer || selectedBalance <= 0) return;
    try {
      await navigator.clipboard.writeText(
        buildReminderText(selectedCustomer, selectedBalance),
      );
      setCopiedReminder(true);
      setTimeout(() => setCopiedReminder(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleOpenWhatsApp = () => {
    if (!selectedCustomer || selectedBalance <= 0) return;
    const digits = selectedCustomer.phone.replace(/\D/g, '');
    const text = encodeURIComponent(
      buildReminderText(selectedCustomer, selectedBalance),
    );
    const url = digits
      ? `https://wa.me/${digits}?text=${text}`
      : `https://wa.me/?text=${text}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div>
      {/* KPI Summary */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Total Receivable (Udhar)</span>
          </div>
          <div className="kpi-value tabular" style={{ color: 'var(--danger)' }}>
            {formatCurrency(totalOutstanding, sym)}
          </div>
          <div className="kpi-meta">
            Across {owingCount} customer{owingCount === 1 ? '' : 's'} with due
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>Payments Collected</span>
          </div>
          <div className="kpi-value tabular" style={{ color: 'var(--success)' }}>
            {formatCurrency(totalCollected, sym)}
          </div>
          <div className="kpi-meta">Total recorded debt repayments</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>Total Khata Accounts</span>
          </div>
          <div className="kpi-value tabular">{state.customers.length}</div>
          <div className="kpi-meta">
            {state.customers.length - owingCount} settled accounts
          </div>
        </div>
      </div>

      <div className="khata-layout">
        {/* Left: Customers list */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Customers</h3>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className="btn btn-sm"
                disabled={filteredCustomers.length === 0}
                onClick={async () => {
                  const { downloadAllDebtSummaryPdf } = await import(
                    '../utils/pdfExport'
                  );
                  downloadAllDebtSummaryPdf(
                    filteredCustomers.map((customer) => ({
                      customer,
                      balance: customerBalances.get(customer.id) ?? 0,
                    })),
                    totalOutstanding,
                    state.settings,
                  );
                }}
                title="Download all customer dues PDF"
              >
                <Download size={13} />
                All PDF
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={openNewCustomerModal}
              >
                <UserPlus size={14} />
                Add
              </button>
            </div>
          </div>

          <div
            style={{
              padding: '12px 14px',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ position: 'relative' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#64748b',
                }}
              />
              <input
                className="input"
                style={{ paddingLeft: 30 }}
                placeholder="Search customer or phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              {(
                [
                  ['all', 'All'],
                  ['owing', 'Has Due'],
                  ['settled', 'Settled'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  className={`btn btn-sm ${
                    filter === key ? 'btn-primary' : ''
                  }`}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ maxHeight: 540, overflowY: 'auto' }}>
            {filteredCustomers.length === 0 ? (
              <div className="empty-state">No customers match your filter.</div>
            ) : (
              filteredCustomers.map((customer) => {
                const bal = customerBalances.get(customer.id) ?? 0;
                const isSelected = selectedCustomer?.id === customer.id;
                return (
                  <button
                    key={customer.id}
                    className={`customer-row ${isSelected ? 'active' : ''}`}
                    onClick={() => setSelectedId(customer.id)}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: 13.5,
                          color: 'var(--text)',
                        }}
                      >
                        {customer.name}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {customer.phone || 'No phone'}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div
                        className="tabular"
                        style={{
                          fontWeight: 700,
                          fontSize: 13.5,
                          color:
                            bal > 0
                              ? 'var(--danger)'
                              : bal < 0
                                ? 'var(--primary)'
                                : 'var(--success)',
                        }}
                      >
                        {formatCurrency(Math.abs(bal), sym)}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {bal > 0 ? 'You will get' : bal < 0 ? 'Advance' : 'Settled'}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Selected customer detail */}
        <div className="card">
          {!selectedCustomer ? (
            <div className="empty-state">
              Select or add a customer to manage their debt / Khata ledger.
            </div>
          ) : (
            <>
              <div
                className="card-header"
                style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}
              >
                <div>
                  <div
                    style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                  >
                    <h3 className="card-title" style={{ fontSize: 17 }}>
                      {selectedCustomer.name}
                    </h3>
                    {selectedCustomer.creditLimit > 0 &&
                      selectedBalance > selectedCustomer.creditLimit && (
                        <span className="badge badge-danger">
                          <AlertTriangle size={12} />
                          Over limit (
                          {formatCurrency(selectedCustomer.creditLimit, sym)})
                        </span>
                      )}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      gap: 12,
                      flexWrap: 'wrap',
                      fontSize: 12.5,
                      color: 'var(--text-muted)',
                      marginTop: 4,
                    }}
                  >
                    {selectedCustomer.phone && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <Phone size={12} />
                        {selectedCustomer.phone}
                      </span>
                    )}
                    {selectedCustomer.address && (
                      <span>{selectedCustomer.address}</span>
                    )}
                  </div>
                  {selectedCustomer.notes && (
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                        marginTop: 4,
                      }}
                    >
                      Note: {selectedCustomer.notes}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      const { downloadCustomerLedgerPdf } = await import(
                        '../utils/pdfExport'
                      );
                      downloadCustomerLedgerPdf(
                        selectedCustomer,
                        customerLedgerRows,
                        selectedBalance,
                        state.settings,
                      );
                    }}
                  >
                    <Download size={13} />
                    Download PDF
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => openEditCustomerModal(selectedCustomer)}
                  >
                    <Edit3 size={13} />
                    Edit
                  </button>
                  <button
                    className="btn btn-sm"
                    style={{ color: 'var(--danger)' }}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Delete ${selectedCustomer.name} and all their debt entries?`,
                        )
                      ) {
                        deleteCustomer(selectedCustomer.id);
                      }
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {/* Balance Banner & Quick Actions */}
              <div
                style={{
                  padding: 18,
                  background: 'var(--surface-subtle)',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {selectedBalance > 0
                      ? 'Pending Balance (Customer Owes You)'
                      : selectedBalance < 0
                        ? 'Advance Credit'
                        : 'Account Status'}
                  </div>
                  <div
                    className="tabular"
                    style={{
                      fontSize: 28,
                      fontWeight: 700,
                      color:
                        selectedBalance > 0
                          ? 'var(--danger)'
                          : 'var(--success)',
                    }}
                  >
                    {selectedBalance === 0
                      ? 'Settled (0)'
                      : formatCurrency(Math.abs(selectedBalance), sym)}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-primary"
                    onClick={() => openDebtModal('payment')}
                  >
                    <ArrowDownLeft size={15} />
                    Receive Payment
                  </button>
                  <button
                    className="btn"
                    onClick={() => openDebtModal('adjustment_add')}
                  >
                    <ArrowUpRight size={15} />
                    Add Credit / Udhar
                  </button>
                  {selectedBalance > 0 && (
                    <>
                      <button className="btn" onClick={handleCopyReminder}>
                        {copiedReminder ? (
                          <Check size={14} />
                        ) : (
                          <Copy size={14} />
                        )}
                        {copiedReminder ? 'Copied!' : 'Copy Reminder'}
                      </button>
                      <button className="btn" onClick={handleOpenWhatsApp}>
                        <MessageSquare size={14} />
                        WhatsApp
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Ledger History */}
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type & Note</th>
                      <th className="num">Given (+)</th>
                      <th className="num">Received (-)</th>
                      <th className="num">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customerLedgerRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="empty-state">
                          No debt or payment entries yet for{' '}
                          {selectedCustomer.name}.
                        </td>
                      </tr>
                    ) : (
                      customerLedgerRows.map(({ tx, runningBalance }) => {
                        const isDebit =
                          tx.type === 'credit_sale' ||
                          tx.type === 'adjustment_add';
                        const linkedInvoice = tx.invoiceId
                          ? state.invoices.find((i) => i.id === tx.invoiceId)
                          : undefined;

                        return (
                          <tr key={tx.id}>
                            <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                              {new Date(tx.createdAt).toLocaleString([], {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              })}
                            </td>
                            <td>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  flexWrap: 'wrap',
                                }}
                              >
                                <span
                                  className={`badge ${
                                    isDebit ? 'badge-danger' : 'badge-success'
                                  }`}
                                >
                                  {tx.type === 'credit_sale'
                                    ? 'Credit Bill'
                                    : tx.type === 'payment'
                                      ? `Paid (${tx.paymentMethod ?? 'Cash'})`
                                      : tx.type === 'adjustment_add'
                                        ? 'Manual Udhar'
                                        : 'Waiver / Adj'}
                                </span>
                                {linkedInvoice && (
                                  <button
                                    className="btn btn-sm"
                                    style={{ padding: '2px 7px', fontSize: 11.5 }}
                                    onClick={() =>
                                      setReceiptInvoice(linkedInvoice)
                                    }
                                  >
                                    <Receipt size={11} />
                                    {linkedInvoice.invoiceNumber}
                                  </button>
                                )}
                              </div>
                              <div
                                style={{
                                  fontSize: 12,
                                  color: 'var(--text-secondary)',
                                  marginTop: 3,
                                }}
                              >
                                {tx.note}
                              </div>
                            </td>
                            <td
                              className="num tabular"
                              style={{ color: 'var(--danger)', fontWeight: 600 }}
                            >
                              {isDebit ? formatCurrency(tx.amount, sym) : '—'}
                            </td>
                            <td
                              className="num tabular"
                              style={{ color: 'var(--success)', fontWeight: 600 }}
                            >
                              {!isDebit ? formatCurrency(tx.amount, sym) : '—'}
                            </td>
                            <td className="num tabular" style={{ fontWeight: 700 }}>
                              {formatCurrency(runningBalance, sym)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add/Edit Customer Modal */}
      {customerModal.open && (
        <div
          className="modal-backdrop"
          onClick={() => setCustomerModal({ open: false })}
        >
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveCustomer}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                {customerModal.editing ? 'Edit Customer' : 'Add New Customer'}
              </h3>
            </div>
            <div
              className="modal-body"
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div className="form-grid">
                <div>
                  <label className="field-label">Customer Name *</label>
                  <input
                    className="input"
                    required
                    autoFocus
                    value={custForm.name}
                    onChange={(e) =>
                      setCustForm({ ...custForm, name: e.target.value })
                    }
                    placeholder="e.g. Ramesh Sharma"
                  />
                </div>
                <div>
                  <label className="field-label">Phone Number</label>
                  <input
                    className="input"
                    value={custForm.phone}
                    onChange={(e) =>
                      setCustForm({ ...custForm, phone: e.target.value })
                    }
                    placeholder="e.g. 9820112233"
                  />
                </div>
              </div>
              <div className="form-grid">
                <div>
                  <label className="field-label">Address</label>
                  <input
                    className="input"
                    value={custForm.address}
                    onChange={(e) =>
                      setCustForm({ ...custForm, address: e.target.value })
                    }
                    placeholder="Street / Area"
                  />
                </div>
                <div>
                  <label className="field-label">
                    Credit Limit Alert ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    className="input tabular"
                    value={custForm.creditLimit}
                    onChange={(e) =>
                      setCustForm({ ...custForm, creditLimit: e.target.value })
                    }
                    placeholder="0 = No limit"
                  />
                </div>
              </div>
              <div>
                <label className="field-label">Notes</label>
                <input
                  className="input"
                  value={custForm.notes}
                  onChange={(e) =>
                    setCustForm({ ...custForm, notes: e.target.value })
                  }
                  placeholder="e.g. Pays monthly on 5th"
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn"
                onClick={() => setCustomerModal({ open: false })}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                <Plus size={15} />
                Save Customer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Debt Transaction Modal */}
      {entryModal.open && selectedCustomer && (
        <div
          className="modal-backdrop"
          onClick={() => setEntryModal({ open: false, type: 'payment' })}
        >
          <form
            className="modal-card"
            style={{ maxWidth: 420 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveDebtEntry}
          >
            <div className="modal-header">
              <h3 className="modal-title">
                {entryModal.type === 'payment'
                  ? `Receive Payment — ${selectedCustomer.name}`
                  : entryModal.type === 'adjustment_add'
                    ? `Add Udhar / Credit — ${selectedCustomer.name}`
                    : `Waive Balance — ${selectedCustomer.name}`}
              </h3>
            </div>
            <div
              className="modal-body"
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div>
                <label className="field-label">Entry Type</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      entryModal.type === 'payment' ? 'btn-primary' : ''
                    }`}
                    onClick={() =>
                      setEntryModal({ ...entryModal, type: 'payment' })
                    }
                  >
                    Payment (-)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      entryModal.type === 'adjustment_add' ? 'btn-primary' : ''
                    }`}
                    onClick={() =>
                      setEntryModal({ ...entryModal, type: 'adjustment_add' })
                    }
                  >
                    Add Debt (+)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      entryModal.type === 'adjustment_sub' ? 'btn-primary' : ''
                    }`}
                    onClick={() =>
                      setEntryModal({ ...entryModal, type: 'adjustment_sub' })
                    }
                  >
                    Waive (-)
                  </button>
                </div>
              </div>

              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <label className="field-label">Amount ({sym}) *</label>
                  {entryModal.type === 'payment' && selectedBalance > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ padding: '2px 6px', color: 'var(--primary)' }}
                      onClick={() => setEntryAmount(String(selectedBalance))}
                    >
                      Full Due ({formatCurrency(selectedBalance, sym)})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  autoFocus
                  className="input tabular"
                  value={entryAmount}
                  onChange={(e) => setEntryAmount(e.target.value)}
                  placeholder="Enter amount"
                />
              </div>

              {entryModal.type === 'payment' && (
                <div>
                  <label className="field-label">Payment Method</label>
                  <select
                    className="select"
                    value={entryMethod}
                    onChange={(e) =>
                      setEntryMethod(e.target.value as PaymentMethod)
                    }
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Card</option>
                    <option value="Bank">Bank Transfer</option>
                  </select>
                </div>
              )}

              <div>
                <label className="field-label">Note</label>
                <input
                  className="input"
                  value={entryNote}
                  onChange={(e) => setEntryNote(e.target.value)}
                  placeholder={
                    entryModal.type === 'payment'
                      ? 'e.g. Paid in cash at counter'
                      : 'e.g. Old register balance'
                  }
                />
              </div>

              {entryError && (
                <div
                  style={{
                    background: 'var(--danger-soft)',
                    color: 'var(--danger-ink)',
                    padding: '8px 10px',
                    borderRadius: 6,
                    fontSize: 12.5,
                  }}
                >
                  {entryError}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn"
                onClick={() =>
                  setEntryModal({ open: false, type: 'payment' })
                }
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save Entry
              </button>
            </div>
          </form>
        </div>
      )}

      {receiptInvoice && (
        <ReceiptModal
          invoice={receiptInvoice}
          settings={state.settings}
          onClose={() => setReceiptInvoice(null)}
        />
      )}
    </div>
  );
}
