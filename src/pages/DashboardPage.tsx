import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  IndianRupee,
  Package,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import { useShop } from '../store/ShopContext';
import {
  computeInvoiceProfit,
  formatCurrency,
  getCustomerBalance,
  getTotalOutstandingDebt,
  roundMoney,
} from '../store/shopLogic';

export type AppRoute =
  | 'dashboard'
  | 'billing'
  | 'debt'
  | 'inventory'
  | 'assets'
  | 'settings';

export function DashboardPage({
  onNavigate,
}: {
  onNavigate: (route: AppRoute) => void;
}) {
  const { state } = useShop();
  const sym = state.settings.currencySymbol;

  const summary = useMemo(() => {
    const todayKey = new Date().toDateString();
    let todaySales = 0;
    let todayCollected = 0;
    let todayProfit = 0;
    let todayBills = 0;
    let totalSales = 0;
    let totalProfit = 0;

    for (const inv of state.invoices) {
      const profit = computeInvoiceProfit(inv);
      totalSales += inv.total;
      totalProfit += profit;

      if (new Date(inv.createdAt).toDateString() === todayKey) {
        todayBills++;
        todaySales += inv.total;
        todayCollected += inv.amountPaid;
        todayProfit += profit;
      }
    }

    const totalDebt = getTotalOutstandingDebt(state);
    const lowStockItems = state.products.filter(
      (p) => p.stock <= p.lowStockThreshold,
    );

    const topDebtors = state.customers
      .map((c) => ({
        customer: c,
        balance: getCustomerBalance(c.id, state.debtTransactions),
      }))
      .filter((row) => row.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 6);

    return {
      todaySales: roundMoney(todaySales),
      todayCollected: roundMoney(todayCollected),
      todayProfit: roundMoney(todayProfit),
      todayBills,
      totalSales: roundMoney(totalSales),
      totalProfit: roundMoney(totalProfit),
      totalDebt,
      lowStockItems,
      topDebtors,
    };
  }, [state]);

  return (
    <div>
      {/* Quick Actions */}
      <div
        style={{
          display: 'flex',
          gap: 10,
          marginBottom: 18,
          flexWrap: 'wrap',
        }}
      >
        <button
          className="btn btn-primary"
          onClick={() => onNavigate('billing')}
        >
          <ShoppingCart size={15} />
          Create New Bill
        </button>
        <button className="btn" onClick={() => onNavigate('debt')}>
          <BookOpen size={15} />
          Open Debt / Khata Ledger
        </button>
        <button className="btn" onClick={() => onNavigate('inventory')}>
          <Package size={15} />
          Manage Inventory
        </button>
      </div>

      {/* KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Today&apos;s Sales</span>
            <IndianRupee size={15} />
          </div>
          <div className="kpi-value tabular">
            {formatCurrency(summary.todaySales, sym)}
          </div>
          <div className="kpi-meta">
            {summary.todayBills} bill{summary.todayBills === 1 ? '' : 's'} ·{' '}
            {formatCurrency(summary.todayCollected, sym)} collected
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>Estimated Profit (All Time)</span>
            <TrendingUp size={15} />
          </div>
          <div className="kpi-value tabular" style={{ color: 'var(--success)' }}>
            {formatCurrency(summary.totalProfit, sym)}
          </div>
          <div className="kpi-meta">
            On {formatCurrency(summary.totalSales, sym)} total sales (Today:{' '}
            {formatCurrency(summary.todayProfit, sym)})
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>Total Debt Receivable (Udhar)</span>
            <BookOpen size={15} />
          </div>
          <div className="kpi-value tabular" style={{ color: 'var(--danger)' }}>
            {formatCurrency(summary.totalDebt, sym)}
          </div>
          <div className="kpi-meta">
            {summary.topDebtors.length} customer
            {summary.topDebtors.length === 1 ? '' : 's'} with pending dues
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>Low / Out of Stock</span>
            <AlertTriangle size={15} />
          </div>
          <div
            className="kpi-value tabular"
            style={{
              color:
                summary.lowStockItems.length > 0 ? 'var(--warning)' : undefined,
            }}
          >
            {summary.lowStockItems.length}
          </div>
          <div className="kpi-meta">
            Out of {state.products.length} catalog items
          </div>
        </div>
      </div>

      <div className="grid-2">
        {/* Top Customers with Pending Debt */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Pending Customer Dues (Udhar)</h3>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => onNavigate('debt')}
            >
              View Ledger <ArrowRight size={13} />
            </button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Phone</th>
                  <th className="num">Pending Due</th>
                </tr>
              </thead>
              <tbody>
                {summary.topDebtors.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="empty-state">
                      All customer accounts are settled!
                    </td>
                  </tr>
                ) : (
                  summary.topDebtors.map(({ customer, balance }) => (
                    <tr key={customer.id}>
                      <td>
                        <strong>{customer.name}</strong>
                      </td>
                      <td style={{ color: 'var(--text-muted)' }}>
                        {customer.phone || '—'}
                      </td>
                      <td
                        className="num tabular"
                        style={{ color: 'var(--danger)', fontWeight: 700 }}
                      >
                        {formatCurrency(balance, sym)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low Stock Alert Table */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Items Needing Restock</h3>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => onNavigate('inventory')}
            >
              Inventory <ArrowRight size={13} />
            </button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num">Alert Level</th>
                  <th className="num">In Stock</th>
                </tr>
              </thead>
              <tbody>
                {summary.lowStockItems.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="empty-state">
                      All inventory items are well stocked.
                    </td>
                  </tr>
                ) : (
                  summary.lowStockItems.slice(0, 6).map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.name}</strong>
                      </td>
                      <td className="num tabular" style={{ color: 'var(--text-muted)' }}>
                        {item.lowStockThreshold} {item.unit}
                      </td>
                      <td className="num">
                        <span
                          className={`badge tabular ${
                            item.stock <= 0 ? 'badge-danger' : 'badge-warning'
                          }`}
                        >
                          {item.stock} {item.unit}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Bills */}
      <div className="card" style={{ marginTop: 18 }}>
        <div className="card-header">
          <h3 className="card-title">Recent Bills</h3>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => onNavigate('billing')}
          >
            Open Billing <ArrowRight size={13} />
          </button>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Bill #</th>
                <th>Customer</th>
                <th>Mode</th>
                <th className="num">Total</th>
                <th className="num">Due</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {state.invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-state">
                    No bills created yet.
                  </td>
                </tr>
              ) : (
                state.invoices.slice(0, 6).map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <strong>{inv.invoiceNumber}</strong>
                    </td>
                    <td>{inv.customerName}</td>
                    <td>{inv.paymentMode}</td>
                    <td className="num tabular">
                      {formatCurrency(inv.total, sym)}
                    </td>
                    <td
                      className="num tabular"
                      style={{
                        color: inv.amountDue > 0 ? 'var(--danger)' : undefined,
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
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
