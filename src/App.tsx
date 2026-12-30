import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Database,
  LayoutDashboard,
  LogOut,
  Moon,
  Package,
  Plus,
  RefreshCw,
  Settings,
  ShoppingCart,
  Store,
  Sun,
  Wallet,
} from 'lucide-react';
import { ShopProvider, useShop } from './store/ShopContext';
import {
  computeFinancialSummary,
  formatCurrency,
  getTotalOutstandingDebt,
} from './store/shopLogic';
import { AppRoute, DashboardPage } from './pages/DashboardPage';
import { AuthPage } from './pages/AuthPage';

const BillingPage = lazy(() =>
  import('./pages/BillingPage').then((m) => ({ default: m.BillingPage })),
);
const DebtLedgerPage = lazy(() =>
  import('./pages/DebtLedgerPage').then((m) => ({ default: m.DebtLedgerPage })),
);
const InventoryPage = lazy(() =>
  import('./pages/InventoryPage').then((m) => ({ default: m.InventoryPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const AssetsLiabilitiesPanel = lazy(() =>
  import('./components/AssetsLiabilitiesPanel').then((m) => ({
    default: m.AssetsLiabilitiesPanel,
  })),
);

const ROUTE_META: Record<
  AppRoute,
  { title: string; subtitle: string; label: string }
> = {
  dashboard: {
    title: 'Shop Overview',
    subtitle: 'Daily sales, profit, pending Udhar, and stock alerts',
    label: 'Dashboard',
  },
  billing: {
    title: 'Billing & POS',
    subtitle: 'Create bills, apply discounts/tax, and print receipts',
    label: 'Billing',
  },
  debt: {
    title: 'Debt / Khata Ledger',
    subtitle: 'Track customer Udhar, partial payments, and reminders',
    label: 'Debt / Khata',
  },
  inventory: {
    title: 'Inventory Management',
    subtitle: 'Track stock quantities, cost/selling price, and low-stock alerts',
    label: 'Inventory',
  },
  assets: {
    title: 'Assets & Liabilities',
    subtitle: 'Track shop investments, cash, loans, payables, and net capital',
    label: 'Assets & Loans',
  },
  settings: {
    title: 'Settings & Backups',
    subtitle: 'Shop details, currency/tax config, and database backups',
    label: 'Settings',
  },
};

const THEME_STORAGE_KEY = 'shopledger_theme';

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    if (
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function ShopAppShell() {
  const {
    state,
    authStatus,
    authUser,
    storageLabel,
    connectionError,
    retryConnection,
    logout,
  } = useShop();
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () =>
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  const totalDebt = useMemo(() => getTotalOutstandingDebt(state), [state]);
  const lowStockCount = useMemo(
    () =>
      state.products.filter((p) => p.stock <= p.lowStockThreshold).length,
    [state.products],
  );
  const netShopCapital = useMemo(
    () => computeFinancialSummary(state).netShopCapital,
    [state],
  );

  if (authStatus === 'loading') {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--text-muted)',
          fontSize: 14,
        }}
      >
        Connecting to MongoDB shop database...
      </div>
    );
  }

  if (authStatus === 'error') {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: 16,
        }}
      >
        <div className="card" style={{ maxWidth: 440, padding: 24 }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>
            Database Server Unavailable
          </h2>
          <p
            style={{
              margin: '0 0 16px',
              fontSize: 13.5,
              color: 'var(--text-secondary)',
            }}
          >
            {connectionError || 'Could not reach the backend API server.'} Make
            sure the server is running via <code>npm run dev</code>.
          </p>
          <button
            className="btn btn-primary"
            onClick={() => void retryConnection()}
          >
            <RefreshCw size={15} />
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (authStatus === 'setup' || authStatus === 'login') {
    return <AuthPage mode={authStatus} />;
  }

  const navItems: Array<{
    id: AppRoute;
    icon: React.ReactNode;
    badge?: string;
    alert?: boolean;
  }> = [
    { id: 'dashboard', icon: <LayoutDashboard size={17} /> },
    { id: 'billing', icon: <ShoppingCart size={17} /> },
    {
      id: 'debt',
      icon: <BookOpen size={17} />,
      badge:
        totalDebt > 0
          ? formatCurrency(totalDebt, state.settings.currencySymbol)
          : undefined,
      alert: totalDebt > 0,
    },
    {
      id: 'inventory',
      icon: <Package size={17} />,
      badge: lowStockCount > 0 ? String(lowStockCount) : undefined,
      alert: lowStockCount > 0,
    },
    {
      id: 'assets',
      icon: <Wallet size={17} />,
      badge:
        (state.moneyRecords ?? []).length > 0
          ? formatCurrency(netShopCapital, state.settings.currencySymbol)
          : undefined,
      alert: netShopCapital < 0,
    },
    { id: 'settings', icon: <Settings size={17} /> },
  ];

  const meta = ROUTE_META[route];

  return (
    <div className="app-shell">
      <aside className="sidebar no-print">
        <div className="brand">
          <div className="brand-icon">
            <Store size={19} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">{state.settings.shopName}</div>
            <div className="brand-sub">Billing · Khata · Stock</div>
          </div>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`nav-btn ${route === item.id ? 'active' : ''}`}
              onClick={() => setRoute(item.id)}
            >
              <span className="nav-btn-left">
                {item.icon}
                <span>{ROUTE_META[item.id].label}</span>
              </span>
              {item.badge && (
                <span
                  className={`nav-badge tabular ${
                    item.alert && route !== item.id ? 'alert' : ''
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Database size={12} />
            <span>{storageLabel}</span>
          </div>
          <div>
            {state.products.length} items · {state.customers.length} customers
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: 4,
              paddingTop: 8,
              borderTop: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <span style={{ color: '#e2e8f0', fontWeight: 600 }}>
              {authUser?.username}
            </span>
            <button
              className="btn btn-sm"
              style={{
                padding: '4px 8px',
                background: 'rgba(255,255,255,0.08)',
                borderColor: 'rgba(255,255,255,0.12)',
                color: '#e2e8f0',
              }}
              onClick={() => void logout()}
            >
              <LogOut size={12} />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <nav className="mobile-nav-bar no-print">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`nav-btn ${route === item.id ? 'active' : ''}`}
              onClick={() => setRoute(item.id)}
            >
              {item.icon}
              <span>{ROUTE_META[item.id].label}</span>
            </button>
          ))}
          <button
            className="nav-btn"
            style={{ marginLeft: 'auto', color: '#fca5a5' }}
            onClick={() => void logout()}
          >
            <LogOut size={16} />
            <span>Out</span>
          </button>
        </nav>

        <header className="topbar no-print">
          <div>
            <h1 className="topbar-title">{meta.title}</h1>
            <p className="topbar-subtitle">{meta.subtitle}</p>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={toggleTheme}
              title={
                theme === 'light'
                  ? 'Switch to Night (Dark) Theme'
                  : 'Switch to Day (Light) Theme'
              }
              aria-label="Toggle day and night theme"
            >
              {theme === 'light' ? (
                <>
                  <Moon size={14} />
                  <span>Night</span>
                </>
              ) : (
                <>
                  <Sun size={14} />
                  <span>Day</span>
                </>
              )}
            </button>
            {route !== 'billing' && (
              <button
                className="btn btn-primary"
                onClick={() => setRoute('billing')}
              >
                <Plus size={15} />
                New Bill
              </button>
            )}
          </div>
        </header>

        <main className="page-content">
          {route === 'dashboard' && <DashboardPage onNavigate={setRoute} />}
          <Suspense
            fallback={
              <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                Loading page...
              </div>
            }
          >
            {route === 'billing' && <BillingPage />}
            {route === 'debt' && <DebtLedgerPage />}
            {route === 'inventory' && <InventoryPage />}
            {route === 'assets' && <AssetsLiabilitiesPanel />}
            {route === 'settings' && <SettingsPage />}
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ShopProvider>
      <ShopAppShell />
    </ShopProvider>
  );
}
