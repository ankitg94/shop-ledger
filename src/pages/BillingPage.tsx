import { useMemo, useState } from 'react';
import {
  Download,
  FileText,
  Minus,
  Plus,
  Receipt,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useShop } from '../store/ShopContext';
import {
  calculateCheckoutTotals,
  formatCurrency,
  getCustomerBalance,
  roundMoney,
} from '../store/shopLogic';
import { Invoice, InvoicePaymentMode, Product } from '../types/shop';
import { ReceiptModal } from '../components/ReceiptModal';

interface CartRow {
  productId: string;
  name: string;
  unit: string;
  bundleUnit?: string;
  unitsPerBundle?: number;
  bundlePrice?: number;
  packUnit?: string;
  unitsPerPack?: number;
  retailPrice: number;
  wholesalePrice?: number;
  wholesalePackPrice?: number;
  priceTier: 'retail' | 'wholesale';
  sellUnit: 'unit' | 'bundle' | 'pack';
  qty: number;
  unitPrice: number;
  stock: number;
}

export function BillingPage() {
  const { state, createBill, addOrUpdateCustomer } = useShop();
  const sym = state.settings.currencySymbol;

  const [tab, setTab] = useState<'pos' | 'history'>('pos');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [cart, setCart] = useState<CartRow[]>([]);
  const [customerId, setCustomerId] = useState<string>('');
  const [discount, setDiscount] = useState<string>('0');
  const [taxPercent, setTaxPercent] = useState<string>(
    String(state.settings.defaultTaxPercent),
  );
  const [paymentMode, setPaymentMode] = useState<InvoicePaymentMode>('Cash');
  const [customPaid, setCustomPaid] = useState<string>('0');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<Invoice | null>(null);

  // Quick add customer modal inside POS
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');

  // History filter
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    state.products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [state.products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.subCategory ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.products, search, selectedCategory]);

  const parsedDiscount = Math.max(0, Number(discount) || 0);
  const parsedTax = Math.max(0, Number(taxPercent) || 0);

  const previewBeforePaid = useMemo(
    () => calculateCheckoutTotals(cart, parsedDiscount, parsedTax, 0),
    [cart, parsedDiscount, parsedTax],
  );

  const effectiveAmountPaid = useMemo(() => {
    if (paymentMode === 'Credit') return 0;
    if (paymentMode === 'Split') {
      return Math.max(
        0,
        Math.min(Number(customPaid) || 0, previewBeforePaid.total),
      );
    }
    return previewBeforePaid.total;
  }, [paymentMode, customPaid, previewBeforePaid.total]);

  const totals = useMemo(
    () =>
      calculateCheckoutTotals(
        cart,
        parsedDiscount,
        parsedTax,
        effectiveAmountPaid,
      ),
    [cart, parsedDiscount, parsedTax, effectiveAmountPaid],
  );

  const addProductToCart = (product: Product) => {
    setError(null);
    setCart((prev) => {
      const existing = prev.find((r) => r.productId === product.id);
      if (existing) {
        return prev.map((r) =>
          r.productId === product.id ? { ...r, qty: r.qty + 1 } : r,
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          unit: product.unit,
          bundleUnit: product.bundleUnit,
          unitsPerBundle: product.unitsPerBundle,
          bundlePrice: product.bundlePrice,
          packUnit: product.packUnit,
          unitsPerPack: product.unitsPerPack,
          retailPrice: product.sellingPrice,
          wholesalePrice: product.wholesalePrice,
          wholesalePackPrice: product.wholesalePackPrice,
          priceTier: 'retail',
          sellUnit: 'unit',
          qty: 1,
          unitPrice: product.sellingPrice,
          stock: product.stock,
        },
      ];
    });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim() && filteredProducts.length > 0) {
      e.preventDefault();
      const exactSku = filteredProducts.find(
        (p) => p.sku.toLowerCase() === search.trim().toLowerCase(),
      );
      addProductToCart(exactSku ?? filteredProducts[0]);
      setSearch('');
    }
  };

  const updateCartQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((r) => r.productId !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((r) => (r.productId === productId ? { ...r, qty } : r)),
    );
  };

  const updateCartPrice = (productId: string, unitPrice: number) => {
    setCart((prev) =>
      prev.map((r) =>
        r.productId === productId
          ? { ...r, unitPrice: Math.max(0, unitPrice) }
          : r,
      ),
    );
  };

  const computeCartRowUnitPrice = (
    r: CartRow,
    sellUnit: 'unit' | 'bundle' | 'pack',
    priceTier: 'retail' | 'wholesale',
  ): number => {
    const hasPack =
      Boolean(r.packUnit) &&
      typeof r.unitsPerPack === 'number' &&
      r.unitsPerPack > 1;
    const hasBundle =
      Boolean(r.bundleUnit) &&
      typeof r.unitsPerBundle === 'number' &&
      r.unitsPerBundle > 1;
    const mult =
      sellUnit === 'pack' && hasPack
        ? r.unitsPerPack!
        : sellUnit === 'bundle' && hasBundle
          ? r.unitsPerBundle!
          : 1;
    const tierBase =
      priceTier === 'wholesale' && r.wholesalePrice !== undefined
        ? r.wholesalePrice
        : r.retailPrice;
    if (sellUnit === 'pack' && hasPack) {
      if (priceTier === 'wholesale' && r.wholesalePackPrice !== undefined) {
        return roundMoney(r.wholesalePackPrice);
      }
      if (priceTier !== 'wholesale' && hasBundle && r.bundlePrice !== undefined) {
        return roundMoney((r.unitsPerPack! / r.unitsPerBundle!) * r.bundlePrice);
      }
    }
    if (
      sellUnit === 'bundle' &&
      hasBundle &&
      priceTier !== 'wholesale' &&
      r.bundlePrice !== undefined
    ) {
      return roundMoney(r.bundlePrice);
    }
    return roundMoney(tierBase * mult);
  };

  const changeCartSellUnit = (
    productId: string,
    sellUnit: 'unit' | 'bundle' | 'pack',
  ) => {
    setCart((prev) =>
      prev.map((r) => {
        if (r.productId !== productId) return r;
        return {
          ...r,
          sellUnit,
          unitPrice: computeCartRowUnitPrice(r, sellUnit, r.priceTier),
        };
      }),
    );
  };

  const toggleCartPriceTier = (
    productId: string,
    priceTier: 'retail' | 'wholesale',
  ) => {
    setCart((prev) =>
      prev.map((r) => {
        if (r.productId !== productId) return r;
        return {
          ...r,
          priceTier,
          unitPrice: computeCartRowUnitPrice(r, r.sellUnit, priceTier),
        };
      }),
    );
  };

  const handleCheckout = async () => {
    setError(null);
    try {
      const invoice = await createBill({
        items: cart.map((c) => ({
          productId: c.productId,
          qty: c.qty,
          unitPrice: c.unitPrice,
          sellUnit: c.sellUnit,
          sellByPack: c.sellUnit === 'pack',
          priceTier: c.priceTier,
        })),
        customerId: customerId || undefined,
        discount: parsedDiscount,
        taxPercent: parsedTax,
        amountPaid: effectiveAmountPaid,
        paymentMode,
        note,
      });
      setCart([]);
      setDiscount('0');
      setCustomPaid('0');
      setNote('');
      setPaymentMode('Cash');
      setCustomerId('');
      setActiveReceipt(invoice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create bill.');
    }
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    try {
      const created = await addOrUpdateCustomer({
        name: newCustName,
        phone: newCustPhone,
        address: '',
        notes: '',
        creditLimit: 0,
      });
      setCustomerId(created.id);
      setNewCustName('');
      setNewCustPhone('');
      setShowQuickCustomer(false);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not add customer.',
      );
    }
  };

  const filteredInvoices = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return state.invoices.filter((inv) => {
      if (historyStatus !== 'all' && inv.status !== historyStatus) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q)
      );
    });
  }, [state.invoices, historySearch, historyStatus]);

  return (
    <div>
      <div
        style={{
          display: 'flex',
          gap: 8,
          marginBottom: 16,
          flexWrap: 'wrap',
        }}
      >
        <button
          className={`btn ${tab === 'pos' ? 'btn-primary' : ''}`}
          onClick={() => setTab('pos')}
        >
          <ShoppingCart size={15} />
          New Bill (POS)
        </button>
        <button
          className={`btn ${tab === 'history' ? 'btn-primary' : ''}`}
          onClick={() => setTab('history')}
        >
          <FileText size={15} />
          Bill History ({state.invoices.length})
        </button>
      </div>

      {tab === 'pos' ? (
        <div className="pos-layout">
          {/* Left: Product Catalog */}
          <div className="card">
            <div className="card-header" style={{ flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
                <Search
                  size={15}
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
                  style={{ paddingLeft: 32 }}
                  placeholder="Search item name or scan SKU (Press Enter to add)..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                />
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    className={`btn btn-sm ${
                      selectedCategory === cat ? 'btn-primary' : ''
                    }`}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="card-body">
              {filteredProducts.length === 0 ? (
                <div className="empty-state">
                  No matching items in inventory. Add products in the Inventory
                  tab first.
                </div>
              ) : (
                <div className="product-grid">
                  {filteredProducts.map((product) => {
                    const isOut = product.stock <= 0;
                    const isLow =
                      !isOut && product.stock <= product.lowStockThreshold;
                    return (
                      <button
                        key={product.id}
                        className="product-tile"
                        onClick={() => addProductToCart(product)}
                      >
                        <div>
                          <div className="product-tile-name">{product.name}</div>
                          <div className="product-tile-meta">
                            {product.sku ? `${product.sku} · ` : ''}
                            {product.category}
                            {product.subCategory
                              ? ` / ${product.subCategory}`
                              : ''}
                            {product.packUnit &&
                            product.unitsPerPack &&
                            product.unitsPerPack > 1
                              ? ` · 1 ${product.packUnit}=${product.unitsPerPack} ${product.unit}`
                              : ''}
                          </div>
                        </div>
                        <div className="product-tile-bottom">
                          <span className="product-tile-price tabular">
                            {formatCurrency(product.sellingPrice, sym)}
                          </span>
                          <span
                            className={`badge ${
                              isOut
                                ? 'badge-danger'
                                : isLow
                                  ? 'badge-warning'
                                  : 'badge-neutral'
                            }`}
                          >
                            {product.stock} {product.unit}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Current Bill Cart */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                Current Bill #{state.settings.nextInvoiceNumber}
              </h3>
              {cart.length > 0 && (
                <button
                  className="btn btn-sm btn-ghost"
                  style={{ color: '#dc2626' }}
                  onClick={() => setCart([])}
                >
                  Clear
                </button>
              )}
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Customer selection */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 5,
                  }}
                >
                  <label className="field-label" style={{ marginBottom: 0 }}>
                    Customer
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    style={{ padding: '2px 6px', color: 'var(--primary)' }}
                    onClick={() => setShowQuickCustomer(true)}
                  >
                    <UserPlus size={13} />
                    Quick Add
                  </button>
                </div>
                <select
                  className="select"
                  value={customerId}
                  onChange={(e) => {
                    setCustomerId(e.target.value);
                    setError(null);
                  }}
                >
                  <option value="">Walk-in Customer (Cash/UPI/Card)</option>
                  {state.customers.map((c) => {
                    const bal = getCustomerBalance(
                      c.id,
                      state.debtTransactions,
                    );
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.phone ? ` (${c.phone})` : ''}
                        {bal > 0
                          ? ` — Due: ${formatCurrency(bal, sym)}`
                          : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Cart items */}
              {cart.length === 0 ? (
                <div
                  className="empty-state"
                  style={{
                    padding: '24px 12px',
                    background: 'var(--surface-subtle)',
                    borderRadius: 8,
                    border: '1px dashed var(--border-strong)',
                  }}
                >
                  Click items on the left to add them to this bill.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {cart.map((row) => (
                    <div
                      key={row.productId}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        padding: '9px 10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 7,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <strong style={{ fontSize: 13 }}>{row.name}</strong>
                        <button
                          className="btn btn-ghost btn-sm"
                          style={{ padding: 4, color: '#64748b' }}
                          onClick={() => updateCartQty(row.productId, 0)}
                          title="Remove item"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      {((row.packUnit &&
                        row.unitsPerPack &&
                        row.unitsPerPack > 1) ||
                        (row.bundleUnit &&
                          row.unitsPerBundle &&
                          row.unitsPerBundle > 1) ||
                        row.wholesalePrice !== undefined) && (
                        <div
                          style={{
                            display: 'flex',
                            gap: 5,
                            flexWrap: 'wrap',
                          }}
                        >
                          {((row.packUnit &&
                            row.unitsPerPack &&
                            row.unitsPerPack > 1) ||
                            (row.bundleUnit &&
                              row.unitsPerBundle &&
                              row.unitsPerBundle > 1)) && (
                            <button
                              type="button"
                              className={`btn btn-sm ${
                                row.sellUnit === 'unit' ? 'btn-primary' : ''
                              }`}
                              style={{ padding: '2px 8px', fontSize: 11.5 }}
                              onClick={() =>
                                changeCartSellUnit(row.productId, 'unit')
                              }
                            >
                              {row.unit}
                            </button>
                          )}
                          {row.bundleUnit &&
                            row.unitsPerBundle &&
                            row.unitsPerBundle > 1 && (
                              <button
                                type="button"
                                className={`btn btn-sm ${
                                  row.sellUnit === 'bundle'
                                    ? 'btn-primary'
                                    : ''
                                }`}
                                style={{ padding: '2px 8px', fontSize: 11.5 }}
                                onClick={() =>
                                  changeCartSellUnit(row.productId, 'bundle')
                                }
                              >
                                {row.bundleUnit} (×{row.unitsPerBundle})
                              </button>
                            )}
                          {row.packUnit &&
                            row.unitsPerPack &&
                            row.unitsPerPack > 1 && (
                              <button
                                type="button"
                                className={`btn btn-sm ${
                                  row.sellUnit === 'pack' ? 'btn-primary' : ''
                                }`}
                                style={{ padding: '2px 8px', fontSize: 11.5 }}
                                onClick={() =>
                                  changeCartSellUnit(row.productId, 'pack')
                                }
                              >
                                {row.packUnit} (×{row.unitsPerPack})
                              </button>
                            )}
                          {row.wholesalePrice !== undefined && (
                            <>
                              <button
                                type="button"
                                className={`btn btn-sm ${
                                  row.priceTier === 'retail'
                                    ? 'btn-primary'
                                    : ''
                                }`}
                                style={{ padding: '2px 8px', fontSize: 11.5 }}
                                onClick={() =>
                                  toggleCartPriceTier(row.productId, 'retail')
                                }
                              >
                                Retail
                              </button>
                              <button
                                type="button"
                                className={`btn btn-sm ${
                                  row.priceTier === 'wholesale'
                                    ? 'btn-primary'
                                    : ''
                                }`}
                                style={{ padding: '2px 8px', fontSize: 11.5 }}
                                onClick={() =>
                                  toggleCartPriceTier(
                                    row.productId,
                                    'wholesale',
                                  )
                                }
                              >
                                Wholesale
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button
                            className="btn btn-sm"
                            style={{ padding: '4px 7px' }}
                            onClick={() =>
                              updateCartQty(row.productId, row.qty - 1)
                            }
                          >
                            <Minus size={12} />
                          </button>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            className="input tabular"
                            style={{ width: 60, padding: '4px 6px', textAlign: 'center' }}
                            value={row.qty}
                            onChange={(e) =>
                              updateCartQty(
                                row.productId,
                                Math.max(0, Number(e.target.value) || 0),
                              )
                            }
                          />
                          <button
                            className="btn btn-sm"
                            style={{ padding: '4px 7px' }}
                            onClick={() =>
                              updateCartQty(row.productId, row.qty + 1)
                            }
                          >
                            <Plus size={12} />
                          </button>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 12, color: '#64748b' }}>
                            @ {sym}
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            className="input tabular"
                            style={{ width: 76, padding: '4px 6px', textAlign: 'right' }}
                            value={row.unitPrice}
                            onChange={(e) =>
                              updateCartPrice(
                                row.productId,
                                Number(e.target.value) || 0,
                              )
                            }
                          />
                          <span
                            className="tabular"
                            style={{
                              minWidth: 68,
                              textAlign: 'right',
                              fontWeight: 700,
                              fontSize: 13.5,
                            }}
                          >
                            {formatCurrency(row.qty * row.unitPrice, sym)}
                          </span>
                        </div>
                      </div>

                      {(() => {
                        const mult =
                          row.sellUnit === 'pack' &&
                          row.unitsPerPack &&
                          row.unitsPerPack > 1
                            ? row.unitsPerPack
                            : row.sellUnit === 'bundle' &&
                                row.unitsPerBundle &&
                                row.unitsPerBundle > 1
                              ? row.unitsPerBundle
                              : 1;
                        const neededBase = roundMoney(row.qty * mult);
                        const activeUnit =
                          row.sellUnit === 'pack' && row.packUnit
                            ? row.packUnit
                            : row.sellUnit === 'bundle' && row.bundleUnit
                              ? row.bundleUnit
                              : row.unit;
                        if (neededBase <= row.stock) return null;
                        return (
                          <div style={{ fontSize: 11.5, color: '#d97706' }}>
                            Note: Selling {row.qty} {activeUnit} (
                            {neededBase} {row.unit}; system shows {row.stock}{' '}
                            {row.unit} in stock).
                          </div>
                        );
                      })()}
                    </div>
                  ))}
                </div>
              )}

              {/* Discount & Tax */}
              <div className="form-grid">
                <div>
                  <label className="field-label">Discount ({sym})</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="input tabular"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label">
                    {state.settings.taxLabel || 'Tax'} (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="input tabular"
                    value={taxPercent}
                    onChange={(e) => setTaxPercent(e.target.value)}
                  />
                </div>
              </div>

              {/* Payment Mode */}
              <div>
                <label className="field-label">Payment Mode</label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {(
                    ['Cash', 'UPI', 'Card', 'Credit', 'Split'] as InvoicePaymentMode[]
                  ).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`btn btn-sm ${
                        paymentMode === mode ? 'btn-primary' : ''
                      }`}
                      onClick={() => {
                        setPaymentMode(mode);
                        if (mode === 'Split') {
                          setCustomPaid(
                            String(Math.floor(previewBeforePaid.total / 2)),
                          );
                        }
                        setError(null);
                      }}
                    >
                      {mode === 'Credit'
                        ? 'Full Udhar / Debt'
                        : mode === 'Split'
                          ? 'Partial + Udhar'
                          : mode}
                    </button>
                  ))}
                </div>
              </div>

              {paymentMode === 'Split' && (
                <div>
                  <label className="field-label">
                    Amount Paid Now ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={totals.total}
                    step="any"
                    className="input tabular"
                    value={customPaid}
                    onChange={(e) => setCustomPaid(e.target.value)}
                  />
                </div>
              )}

              <div>
                <label className="field-label">Bill Note (optional)</label>
                <input
                  className="input"
                  placeholder="e.g. Home delivery, promise date..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>

              {/* Summary box */}
              <div
                style={{
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Subtotal</span>
                  <span className="tabular">
                    {formatCurrency(totals.subtotal, sym)}
                  </span>
                </div>
                {totals.discount > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      color: 'var(--success)',
                    }}
                  >
                    <span>Discount</span>
                    <span className="tabular">
                      -{formatCurrency(totals.discount, sym)}
                    </span>
                  </div>
                )}
                {totals.taxAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {state.settings.taxLabel} ({parsedTax}%)
                    </span>
                    <span className="tabular">
                      {formatCurrency(totals.taxAmount, sym)}
                    </span>
                  </div>
                )}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 16,
                    fontWeight: 700,
                    borderTop: '1px solid var(--border)',
                    paddingTop: 6,
                    marginTop: 2,
                  }}
                >
                  <span>Total</span>
                  <span className="tabular">
                    {formatCurrency(totals.total, sym)}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Paying Now</span>
                  <span className="tabular" style={{ fontWeight: 600 }}>
                    {formatCurrency(totals.amountPaid, sym)}
                  </span>
                </div>
                {totals.amountDue > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      color: 'var(--danger)',
                      fontWeight: 700,
                    }}
                  >
                    <span>Added to Customer Debt (Khata)</span>
                    <span className="tabular">
                      {formatCurrency(totals.amountDue, sym)}
                    </span>
                  </div>
                )}
              </div>

              {error && (
                <div
                  style={{
                    background: 'var(--danger-soft)',
                    color: 'var(--danger-ink)',
                    padding: '9px 12px',
                    borderRadius: 7,
                    fontSize: 12.5,
                    fontWeight: 500,
                  }}
                >
                  {error}
                </div>
              )}

              <button
                className="btn btn-primary"
                style={{ width: '100%', padding: '11px 16px', fontSize: 14 }}
                disabled={cart.length === 0}
                onClick={handleCheckout}
              >
                <Receipt size={16} />
                Generate Bill & Save
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="card-header" style={{ flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
              <Search
                size={15}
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
                style={{ paddingLeft: 32 }}
                placeholder="Search bill # or customer name..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['all', 'paid', 'partial', 'unpaid'] as const).map((st) => (
                <button
                  key={st}
                  className={`btn btn-sm ${
                    historyStatus === st ? 'btn-primary' : ''
                  }`}
                  onClick={() => setHistoryStatus(st)}
                >
                  {st.charAt(0).toUpperCase() + st.slice(1)}
                </button>
              ))}
              <button
                className="btn btn-sm"
                disabled={filteredInvoices.length === 0}
                onClick={async () => {
                  const { downloadBillingReportPdf } = await import(
                    '../utils/pdfExport'
                  );
                  downloadBillingReportPdf(filteredInvoices, state.settings);
                }}
              >
                <Download size={14} />
                Download PDF
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Bill #</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Mode</th>
                  <th className="num">Total</th>
                  <th className="num">Paid</th>
                  <th className="num">Due</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="empty-state">
                      No bills found.
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td>
                        <strong>{inv.invoiceNumber}</strong>
                      </td>
                      <td style={{ color: 'var(--text-muted)' }}>
                        {new Date(inv.createdAt).toLocaleString([], {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td>{inv.customerName}</td>
                      <td>{inv.items.length} item(s)</td>
                      <td>{inv.paymentMode}</td>
                      <td className="num tabular">
                        <strong>{formatCurrency(inv.total, sym)}</strong>
                      </td>
                      <td className="num tabular">
                        {formatCurrency(inv.amountPaid, sym)}
                      </td>
                      <td
                        className="num tabular"
                        style={{
                          color: inv.amountDue > 0 ? 'var(--danger)' : undefined,
                          fontWeight: inv.amountDue > 0 ? 600 : 400,
                        }}
                      >
                        {formatCurrency(inv.amountDue, sym)}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            inv.status === 'paid'
                              ? 'badge-success'
                              : inv.status === 'partial'
                                ? 'badge-warning'
                                : 'badge-danger'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          className="btn btn-sm"
                          onClick={() => setActiveReceipt(inv)}
                        >
                          <Receipt size={13} />
                          Receipt
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Quick Add Customer Modal */}
      {showQuickCustomer && (
        <div
          className="modal-backdrop"
          onClick={() => setShowQuickCustomer(false)}
        >
          <form
            className="modal-card"
            style={{ maxWidth: 400 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleQuickAddCustomer}
          >
            <div className="modal-header">
              <h3 className="modal-title">Quick Add Customer</h3>
            </div>
            <div
              className="modal-body"
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div>
                <label className="field-label">Customer Name *</label>
                <input
                  className="input"
                  required
                  autoFocus
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="e.g. Suresh Gupta"
                />
              </div>
              <div>
                <label className="field-label">Phone Number</label>
                <input
                  className="input"
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="e.g. 9876543210"
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn"
                onClick={() => setShowQuickCustomer(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save & Select
              </button>
            </div>
          </form>
        </div>
      )}

      {activeReceipt && (
        <ReceiptModal
          invoice={activeReceipt}
          settings={state.settings}
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </div>
  );
}
