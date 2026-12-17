import { useState } from 'react';
import {
  ArrowLeft,
  KeyRound,
  Lock,
  MessageSquare,
  Send,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { useShop } from '../store/ShopContext';

export function AuthPage({ mode }: { mode: 'setup' | 'login' }) {
  const {
    setupOwner,
    login,
    sendForgotPinOtp,
    verifyForgotPinOtp,
    resetPinWithRecovery,
    storageLabel,
  } = useShop();

  const [view, setView] = useState<'setup' | 'login' | 'forgot'>(mode);
  const [forgotTab, setForgotTab] = useState<'whatsapp' | 'recovery'>(
    'whatsapp',
  );

  const [username, setUsername] = useState(mode === 'setup' ? 'owner' : '');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');

  const [otpInput, setOtpInput] = useState('');
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchView = (next: 'login' | 'forgot') => {
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setRecoveryCode('');
    setOtpInput('');
    setOtpSentTo(null);
    setView(next);
  };

  const handleSendWhatsAppOtp = async () => {
    setError(null);
    if (!username.trim()) {
      setError('Enter your username first.');
      return;
    }
    setSendingOtp(true);
    try {
      const masked = await sendForgotPinOtp(username);
      setOtpSentTo(masked);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to send WhatsApp OTP.',
      );
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (
      (view === 'setup' || view === 'forgot') &&
      password !== confirmPassword
    ) {
      setError('PIN / Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (view === 'setup') {
        await setupOwner(username, password, whatsappNumber);
      } else if (view === 'forgot') {
        if (forgotTab === 'whatsapp') {
          await verifyForgotPinOtp(username, otpInput, password);
        } else {
          await resetPinWithRecovery(username, recoveryCode, password);
        }
      } else {
        await login(username, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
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
        style={{ width: '100%', maxWidth: 440, padding: 26 }}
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
                  ? 'Get a 6-digit OTP on your WhatsApp or use Recovery Code'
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

        {view === 'forgot' && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 8,
              marginBottom: 14,
            }}
          >
            <button
              type="button"
              className={`btn btn-sm ${
                forgotTab === 'whatsapp' ? 'btn-primary' : ''
              }`}
              onClick={() => {
                setForgotTab('whatsapp');
                setError(null);
              }}
            >
              <MessageSquare size={14} />
              WhatsApp OTP
            </button>
            <button
              type="button"
              className={`btn btn-sm ${
                forgotTab === 'recovery' ? 'btn-primary' : ''
              }`}
              onClick={() => {
                setForgotTab('recovery');
                setError(null);
              }}
            >
              <KeyRound size={14} />
              Recovery Code
            </button>
          </div>
        )}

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

          {view === 'setup' && (
            <div>
              <label className="field-label">
                WhatsApp Number (+91 India, for Forgot PIN OTP)
              </label>
              <input
                className="input"
                type="tel"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="e.g. +91 98765 43210 or 9876543210"
              />
            </div>
          )}

          {view === 'forgot' && forgotTab === 'whatsapp' && (
            <>
              <div>
                <button
                  type="button"
                  className="btn"
                  style={{ width: '100%' }}
                  disabled={sendingOtp}
                  onClick={() => void handleSendWhatsAppOtp()}
                >
                  <Send size={14} />
                  {sendingOtp
                    ? 'Sending OTP...'
                    : otpSentTo
                      ? 'Resend WhatsApp OTP'
                      : 'Send 6-Digit OTP to WhatsApp'}
                </button>
                {otpSentTo && (
                  <div
                    style={{
                      marginTop: 7,
                      fontSize: 12,
                      color: 'var(--success-ink)',
                      background: 'var(--success-soft)',
                      padding: '7px 10px',
                      borderRadius: 6,
                    }}
                  >
                    OTP sent to WhatsApp <strong>{otpSentTo}</strong> (valid 10
                    minutes).
                  </div>
                )}
              </div>

              <div>
                <label className="field-label">6-Digit WhatsApp OTP</label>
                <input
                  className="input tabular"
                  required
                  inputMode="numeric"
                  maxLength={6}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder="Enter 6-digit code"
                  style={{ letterSpacing: '0.16em', fontWeight: 700 }}
                />
              </div>
            </>
          )}

          {view === 'forgot' && forgotTab === 'recovery' && (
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
              <label className="field-label">Confirm New Password / PIN</label>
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
