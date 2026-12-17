import { useState } from 'react';
import { Lock, ShieldCheck, Store } from 'lucide-react';
import { useShop } from '../store/ShopContext';

export function AuthPage({ mode }: { mode: 'setup' | 'login' }) {
  const { setupOwner, login, storageLabel } = useShop();
  const [username, setUsername] = useState(mode === 'setup' ? 'owner' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'setup' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'setup') {
        await setupOwner(username, password);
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
        style={{ width: '100%', maxWidth: 420, padding: 26 }}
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
            <Store size={22} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
              {mode === 'setup'
                ? 'Create Shop Owner Account'
                : 'ShopLedger Sign In'}
            </h1>
            <p
              style={{
                margin: '3px 0 0',
                fontSize: 12.5,
                color: 'var(--text-muted)',
              }}
            >
              {mode === 'setup'
                ? 'Secure your shop database before opening'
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

          <div>
            <label className="field-label">Password / PIN</label>
            <input
              type="password"
              className="input"
              required
              autoComplete={
                mode === 'setup' ? 'new-password' : 'current-password'
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 4 characters"
            />
          </div>

          {mode === 'setup' && (
            <div>
              <label className="field-label">Confirm Password / PIN</label>
              <input
                type="password"
                className="input"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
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
            <Lock size={15} />
            {submitting
              ? 'Please wait...'
              : mode === 'setup'
                ? 'Create Account & Open Shop'
                : 'Unlock Shop'}
          </button>
        </div>
      </form>
    </div>
  );
}
