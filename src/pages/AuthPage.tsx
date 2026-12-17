import { useState } from 'react';
import {
  ArrowLeft,
  HelpCircle,
  KeyRound,
  Lock,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { SECURITY_QUESTIONS } from '../api/client';
import { useShop } from '../store/ShopContext';

export function AuthPage({ mode }: { mode: 'setup' | 'login' }) {
  const {
    setupOwner,
    login,
    fetchSecurityQuestion,
    resetPinWithSecurityQuestion,
    resetPinWithRecovery,
    storageLabel,
  } = useShop();

  const [view, setView] = useState<'setup' | 'login' | 'forgot'>(mode);
  const [forgotTab, setForgotTab] = useState<'question' | 'recovery'>(
    'question',
  );

  const [username, setUsername] = useState(mode === 'setup' ? 'owner' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Setup security question fields
  const [selectedQuestion, setSelectedQuestion] = useState<string>(
    SECURITY_QUESTIONS[0],
  );
  const [customQuestion, setCustomQuestion] = useState('');
  const [securityAnswer, setSecurityAnswer] = useState('');

  // Forgot PIN fields
  const [loadedQuestion, setLoadedQuestion] = useState<string | null>(null);
  const [loadingQuestion, setLoadingQuestion] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchView = (next: 'login' | 'forgot') => {
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setRecoveryCode('');
    setSecurityAnswer('');
    setLoadedQuestion(null);
    setView(next);
  };

  const handleLoadQuestion = async () => {
    setError(null);
    if (!username.trim()) {
      setError('Enter your username first.');
      return;
    }
    setLoadingQuestion(true);
    try {
      const q = await fetchSecurityQuestion(username);
      setLoadedQuestion(q);
    } catch (err) {
      setLoadedQuestion(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load security question.',
      );
    } finally {
      setLoadingQuestion(false);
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
        const finalQuestion =
          selectedQuestion === '__custom__'
            ? customQuestion
            : selectedQuestion;
        await setupOwner(username, password, finalQuestion, securityAnswer);
      } else if (view === 'forgot') {
        if (forgotTab === 'question') {
          if (!loadedQuestion) {
            const q = await fetchSecurityQuestion(username);
            setLoadedQuestion(q);
            setSubmitting(false);
            return;
          }
          await resetPinWithSecurityQuestion(username, securityAnswer, password);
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
            {view === 'forgot' ? (
              <HelpCircle size={21} />
            ) : (
              <Store size={22} />
            )}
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
                  ? 'Answer your security question (like DOB) or use Recovery Code'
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
                forgotTab === 'question' ? 'btn-primary' : ''
              }`}
              onClick={() => {
                setForgotTab('question');
                setError(null);
              }}
            >
              <HelpCircle size={14} />
              Security Question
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
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                required
                autoFocus
                autoComplete="username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (view === 'forgot') setLoadedQuestion(null);
                }}
                placeholder="e.g. owner"
              />
              {view === 'forgot' && forgotTab === 'question' && (
                <button
                  type="button"
                  className="btn"
                  disabled={loadingQuestion}
                  onClick={() => void handleLoadQuestion()}
                >
                  {loadingQuestion ? 'Loading...' : 'Find'}
                </button>
              )}
            </div>
          </div>

          {view === 'setup' && (
            <>
              <div>
                <label className="field-label">
                  Security Question (for Forgot PIN) *
                </label>
                <select
                  className="select"
                  value={selectedQuestion}
                  onChange={(e) => setSelectedQuestion(e.target.value)}
                >
                  {SECURITY_QUESTIONS.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                  <option value="__custom__">
                    Write my own security question...
                  </option>
                </select>
              </div>
              {selectedQuestion === '__custom__' && (
                <div>
                  <label className="field-label">Your Custom Question *</label>
                  <input
                    className="input"
                    required
                    value={customQuestion}
                    onChange={(e) => setCustomQuestion(e.target.value)}
                    placeholder="e.g. What is my lucky number?"
                  />
                </div>
              )}
              <div>
                <label className="field-label">Security Answer *</label>
                <input
                  className="input"
                  required
                  value={securityAnswer}
                  onChange={(e) => setSecurityAnswer(e.target.value)}
                  placeholder="e.g. 15/08/1995 or Mango"
                />
              </div>
            </>
          )}

          {view === 'forgot' && forgotTab === 'question' && loadedQuestion && (
            <>
              <div
                style={{
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: 7,
                  padding: '9px 11px',
                  fontSize: 13,
                }}
              >
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Your Security Question
                </div>
                <strong style={{ display: 'block', marginTop: 2 }}>
                  {loadedQuestion}
                </strong>
              </div>

              <div>
                <label className="field-label">Your Answer *</label>
                <input
                  className="input"
                  required
                  autoFocus
                  value={securityAnswer}
                  onChange={(e) => setSecurityAnswer(e.target.value)}
                  placeholder="Enter your saved answer"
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

          {(view !== 'forgot' ||
            forgotTab === 'recovery' ||
            Boolean(loadedQuestion)) && (
            <>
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
                    {view === 'forgot'
                      ? 'New Password / PIN'
                      : 'Password / PIN'}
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
                    Confirm New Password / PIN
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
            </>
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
                : view === 'forgot' &&
                    forgotTab === 'question' &&
                    !loadedQuestion
                  ? 'Show My Security Question'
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
