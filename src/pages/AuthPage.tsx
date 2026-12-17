import { useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck, Store } from 'lucide-react';
import { useShop } from '../store/ShopContext';

export function AuthPage({ mode }: { mode: 'setup' | 'login' }) {
  const { setupOwner, login, resetPinWithRecovery, storageLabel } = useShop();
  const [view, setView] = useState<'setup' | 'login' | 'forgot'>(mode);
  const [username, setUsername] = useState(mode === 'setup' ? 'owner' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchView = (next: 'login' | 'forgot') => {
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setRecoveryCode('');
    setView(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if ((view === 'setup' || view === 'forgot') && password !== confirmPassword) {
      setError('PIN / Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (view === 'setup') {
        await setupOwner(username, password);
      } else if (view === 'forgot') {
        await resetPinWithRecovery(username, recoveryCode, password);
      } else {
        await login(username, password);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Authentication failed.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: 16,
        background: 'linear-gradient(145deg, #0f172a 0%, #134e4a 100%)',
      }}
    >
      <form
        className="card"
        style={{ width: '100%', maxWidth: 430, padding: 26 }}
        onSubmit={handleSubmit}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            marginBottom: 18,
          }}
        >
          <div className="brand-icon" style={{ width: 42, height: 42 }}>
            {view === 'forgot' ? <KeyRound size={21} /> : <Store size={22} />}
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
              {view === 'setup'
                ? 'Create Shop Owner Account'
                : view === 'forgot'
                  ? 'Reset Forgotten PIN'
                  : 'ShopLedger Sign In'}
            </h1>
            <p
              style={{
                margin: '3px 0 0',
                fontSize: 12.5,
                color: 'var(--text-muted)',
              }}
            >
              {view === 'setup'
                ? 'Secure your shop database before opening'
                : view === 'forgot'
                  ? 'Enter your saved Recovery Code (or OWNER_RESET_CODE)'
                  : 'Sign in to access billing, debt ledger & inventory'}
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: '#f0fdfa',
            border: '1px solid #99f6e4',
            color: '#115e59',
            borderRadius: 8,
            padding: '9px 11px',
            fontSize: 12,
            marginBottom: 16,
          }}
        >
          <ShieldCheck size={16} style={{ flexShrink: 0 }} />
          <span>
            Backed by <strong>{storageLabel}</strong> with encrypted session
            cookies.
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label className="field-label">Username</label>
            <input
              className="input"
              required
              autoFocus
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. owner"
            />
          </div>

          {view === 'forgot' && (
            <div>
              <label className="field-label">Recovery Code</label>
              <input
                className="input"
                required
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="e.g. SL-XXXX-XXXX-XXXX"
                style={{
                  fontFamily:
                    'ui-monospace, SFMono-Regular, Menlo, monospace',
                  letterSpacing: '0.04em',
                }}
              />
            </div>
          )}

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <label className="field-label" style={{ marginBottom: 0 }}>
                {view === 'forgot' ? 'New Password / PIN' : 'Password / PIN'}
              </label>
              {view === 'login' && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{
                    padding: '2px 4px',
                    fontSize: 12,
                    color: 'var(--primary)',
                  }}
                  onClick={() => switchView('forgot')}
                >
                  Forgot PIN?
                </button>
              )}
            </div>
            <input
              type="password"
              className="input"
              required
              autoComplete={
                view === 'login' ? 'current-password' : 'new-password'
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 4 characters"
            />
          </div>

          {(view === 'setup' || view === 'forgot') && (
            <div>
              <label className="field-label">
                {view === 'forgot'
                  ? 'Confirm New Password / PIN'
                  : 'Confirm Password / PIN'}
              </label>
              <input
                type="password"
                className="input"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password / PIN"
              />
            </div>
          )}

          {error && (
            <div
              style={{
                background: 'var(--danger-soft)',
                color: 'var(--danger-ink)',
                padding: '9px 11px',
                borderRadius: 7,
                fontSize: 12.5,
                fontWeight: 500,
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '10px 14px', marginTop: 4 }}
            disabled={submitting}
          >
            {view === 'forgot' ? <KeyRound size={15} /> : <Lock size={15} />}
            {submitting
              ? 'Please wait...'
              : view === 'setup'
                ? 'Create Account & Open Shop'
                : view === 'forgot'
                  ? 'Reset PIN & Sign In'
                  : 'Unlock Shop'}
          </button>

          {view === 'forgot' && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ width: '100%' }}
              onClick={() => switchView('login')}
            >
              <ArrowLeft size={14} />
              Back to Sign In
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
