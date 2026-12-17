import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  HelpCircle,
  KeyRound,
  Lock,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { SECURITY_QUESTIONS } from '../api/client';
import { useShop } from '../store/ShopContext';

export function SettingsPage() {
  const {
    state,
    authUser,
    storageLabel,
    updateSettings,
    importBackup,
    resetToEmpty,
    loadDemoData,
    changePassword,
    regenerateRecoveryCode,
    updateSecurityQuestion,
  } = useShop();

  const [form, setForm] = useState(state.settings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [backupMsg, setBackupMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [secQuestionSelect, setSecQuestionSelect] = useState<string>(
    authUser?.securityQuestion &&
      !(SECURITY_QUESTIONS as readonly string[]).includes(
        authUser.securityQuestion,
      )
      ? '__custom__'
      : authUser?.securityQuestion || SECURITY_QUESTIONS[0],
  );
  const [secCustomQuestion, setSecCustomQuestion] = useState(
    authUser?.securityQuestion &&
      !(SECURITY_QUESTIONS as readonly string[]).includes(
        authUser.securityQuestion,
      )
      ? authUser.securityQuestion
      : '',
  );
  const [secAnswerInput, setSecAnswerInput] = useState('');
  const [secMsg, setSecMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [pinMsg, setPinMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [newRecoveryCode, setNewRecoveryCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    if (newPin !== confirmPin) {
      setPinMsg({ type: 'err', text: 'New PIN / passwords do not match.' });
      return;
    }
    try {
      await changePassword(currentPin, newPin);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinMsg({ type: 'ok', text: 'Owner PIN / password updated!' });
    } catch (err) {
      setPinMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update PIN.',
      });
    }
  };

  const handleGenerateRecoveryCode = async () => {
    setPinMsg(null);
    try {
      const code = await regenerateRecoveryCode();
      setNewRecoveryCode(code);
      setCopiedCode(false);
    } catch (err) {
      setPinMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Could not generate recovery code.',
      });
    }
  };

  const handleSaveSecurityQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecMsg(null);
    const question =
      secQuestionSelect === '__custom__'
        ? secCustomQuestion
        : secQuestionSelect;
    try {
      await updateSecurityQuestion(question, secAnswerInput);
      setSecAnswerInput('');
      setSecMsg({
        type: 'ok',
        text: 'Security question & answer saved!',
      });
    } catch (err) {
      setSecMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Could not save security question.',
      });
    }
  };

  const handleCopyRecovery = async () => {
    if (!newRecoveryCode) return;
    try {
      await navigator.clipboard.writeText(newRecoveryCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      ...form,
      defaultTaxPercent: Math.max(0, Number(form.defaultTaxPercent) || 0),
      nextInvoiceNumber: Math.max(1, Number(form.nextInvoiceNumber) || 1001),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleExportBackup = () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `shop-backup-${dateStamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg({
      type: 'ok',
      text: 'Backup JSON downloaded. Keep it safe for restoring anytime!',
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importBackup(text);
      setBackupMsg({
        type: 'ok',
        text: `Restored backup from "${file.name}" successfully.`,
      });
    } catch (err) {
      setBackupMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to restore backup.',
      });
    }
    e.target.value = '';
  };

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      {/* Shop Profile & Billing Config */}
      <form className="card" onSubmit={handleSave}>
        <div className="card-header">
          <h3 className="card-title">Shop Profile & Billing Settings</h3>
        </div>
        <div
          className="card-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <div>
            <label className="field-label">Shop Name</label>
            <input
              className="input"
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              required
            />
          </div>

          <div className="form-grid">
            <div>
              <label className="field-label">Phone Number</label>
              <input
                className="input"
                value={form.shopPhone}
                onChange={(e) =>
                  setForm({ ...form, shopPhone: e.target.value })
                }
              />
            </div>
            <div>
              <label className="field-label">Currency Symbol</label>
              <select
                className="select"
                value={form.currencySymbol}
                onChange={(e) =>
                  setForm({ ...form, currencySymbol: e.target.value })
                }
              >
                <option value="₹">₹ (INR)</option>
                <option value="$">$ (USD)</option>
                <option value="€">€ (EUR)</option>
                <option value="£">£ (GBP)</option>
                <option value="">None (Numbers only)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="field-label">Shop Address</label>
            <input
              className="input"
              value={form.shopAddress}
              onChange={(e) =>
                setForm({ ...form, shopAddress: e.target.value })
              }
            />
          </div>

          <div className="form-grid">
            <div>
              <label className="field-label">Tax Label</label>
              <input
                className="input"
                value={form.taxLabel}
                onChange={(e) => setForm({ ...form, taxLabel: e.target.value })}
                placeholder="GST / VAT / Tax"
              />
            </div>
            <div>
              <label className="field-label">Default Tax (%)</label>
              <input
                type="number"
                min="0"
                step="any"
                className="input tabular"
                value={form.defaultTaxPercent}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultTaxPercent: Number(e.target.value) || 0,
                  })
                }
              />
            </div>
          </div>

          <div className="form-grid">
            <div>
              <label className="field-label">Next Bill Number</label>
              <input
                type="number"
                min="1"
                className="input tabular"
                value={form.nextInvoiceNumber}
                onChange={(e) =>
                  setForm({
                    ...form,
                    nextInvoiceNumber: Number(e.target.value) || 1001,
                  })
                }
              />
            </div>
            <div>
              <label className="field-label">Receipt Footer Message</label>
              <input
                className="input"
                value={form.receiptFooter}
                onChange={(e) =>
                  setForm({ ...form, receiptFooter: e.target.value })
                }
              />
            </div>
          </div>

          <div style={{ paddingTop: 6 }}>
            <button type="submit" className="btn btn-primary">
              {savedNotice ? <Check size={15} /> : <Save size={15} />}
              {savedNotice ? 'Settings Saved' : 'Save Settings'}
            </button>
          </div>
        </div>
      </form>

      {/* Browser Backup & Reset */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Database
              size={15}
              style={{ verticalAlign: '-2px', marginRight: 6 }}
            />
            Database & Backups ({storageLabel})
          </h3>
        </div>
        <div
          className="card-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            All your shop bills, customer debt ledger, and inventory are saved
            in <strong>{storageLabel}</strong> and protected by your owner
            login. Export a JSON backup regularly for extra safety.
          </p>

          <div
            style={{
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: 12,
              fontSize: 12.5,
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 8,
            }}
          >
            <div>
              Products: <strong>{state.products.length}</strong>
            </div>
            <div>
              Customers: <strong>{state.customers.length}</strong>
            </div>
            <div>
              Bills: <strong>{state.invoices.length}</strong>
            </div>
            <div>
              Debt Entries: <strong>{state.debtTransactions.length}</strong>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={handleExportBackup}>
              <Download size={15} />
              Export Backup (.json)
            </button>
            <button
              className="btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} />
              Import Backup (.json)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={handleImportFile}
            />
          </div>

          {backupMsg && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 7,
                fontSize: 12.5,
                background:
                  backupMsg.type === 'ok'
                    ? 'var(--success-soft)'
                    : 'var(--danger-soft)',
                color:
                  backupMsg.type === 'ok'
                    ? 'var(--success-ink)'
                    : 'var(--danger-ink)',
              }}
            >
              {backupMsg.text}
            </div>
          )}

          <div
            style={{
              borderTop: '1px solid var(--border)',
              paddingTop: 14,
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <button
              className="btn"
              onClick={async () => {
                if (
                  window.confirm(
                    'Replace current data with sample demo shop data?',
                  )
                ) {
                  await loadDemoData();
                  setBackupMsg({
                    type: 'ok',
                    text: 'Sample demo data loaded.',
                  });
                }
              }}
            >
              <RotateCcw size={14} />
              Load Sample Demo Data
            </button>
            <button
              className="btn btn-danger"
              onClick={async () => {
                if (
                  window.confirm(
                    'Clear all products, customers, bills, and debt entries to start fresh? (Settings & owner login will be kept)',
                  )
                ) {
                  await resetToEmpty();
                  setBackupMsg({
                    type: 'ok',
                    text: 'Cleared all shop data. Ready to start fresh!',
                  });
                }
              }}
            >
              <Trash2 size={14} />
              Clear Data & Start Fresh
            </button>
          </div>
        </div>
      </div>

      {/* Account Security & Forgot PIN Recovery */}
      <div className="card" style={{ gridColumn: '1 / -1' }}>
        <div className="card-header">
          <h3 className="card-title">
            <KeyRound
              size={15}
              style={{ verticalAlign: '-2px', marginRight: 6 }}
            />
            Account Security & Forgot PIN Recovery ({authUser?.username})
          </h3>
        </div>
        <div className="card-body grid-2" style={{ alignItems: 'start' }}>
          <form
            onSubmit={handleChangePin}
            style={{ display: 'flex', flexDirection: 'column', gap: 11 }}
          >
            <strong style={{ fontSize: 13.5 }}>Change Owner PIN / Password</strong>
            <div>
              <label className="field-label">Current PIN / Password</label>
              <input
                type="password"
                className="input"
                required
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
              />
            </div>
            <div className="form-grid">
              <div>
                <label className="field-label">New PIN / Password</label>
                <input
                  type="password"
                  className="input"
                  required
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="Min 4 characters"
                />
              </div>
              <div>
                <label className="field-label">Confirm New PIN</label>
                <input
                  type="password"
                  className="input"
                  required
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                />
              </div>
            </div>
            {pinMsg && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 6,
                  fontSize: 12.5,
                  background:
                    pinMsg.type === 'ok'
                      ? 'var(--success-soft)'
                      : 'var(--danger-soft)',
                  color:
                    pinMsg.type === 'ok'
                      ? 'var(--success-ink)'
                      : 'var(--danger-ink)',
                }}
              >
                {pinMsg.text}
              </div>
            )}
            <div>
              <button type="submit" className="btn btn-primary">
                <Lock size={14} />
                Update PIN
              </button>
            </div>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <form
              onSubmit={handleSaveSecurityQuestion}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                paddingBottom: 12,
                borderBottom: '1px solid var(--border)',
              }}
            >
              <strong style={{ fontSize: 13.5 }}>
                <HelpCircle
                  size={14}
                  style={{ verticalAlign: '-2px', marginRight: 5 }}
                />
                Security Question for Forgot PIN
              </strong>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Current question:{' '}
                <strong>
                  {authUser?.securityQuestion || 'Not set yet'}
                </strong>
              </div>
              <select
                className="select"
                value={secQuestionSelect}
                onChange={(e) => setSecQuestionSelect(e.target.value)}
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
              {secQuestionSelect === '__custom__' && (
                <input
                  className="input"
                  required
                  value={secCustomQuestion}
                  onChange={(e) => setSecCustomQuestion(e.target.value)}
                  placeholder="Enter custom security question"
                />
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  required
                  value={secAnswerInput}
                  onChange={(e) => setSecAnswerInput(e.target.value)}
                  placeholder="New answer (e.g. 15/08/1995 or Mango)"
                />
                <button type="submit" className="btn">
                  Save
                </button>
              </div>
              {secMsg && (
                <div
                  style={{
                    padding: '7px 10px',
                    borderRadius: 6,
                    fontSize: 12.5,
                    background:
                      secMsg.type === 'ok'
                        ? 'var(--success-soft)'
                        : 'var(--danger-soft)',
                    color:
                      secMsg.type === 'ok'
                        ? 'var(--success-ink)'
                        : 'var(--danger-ink)',
                  }}
                >
                  {secMsg.text}
                </div>
              )}
            </form>

            <strong style={{ fontSize: 13.5 }}>
              Forgot PIN Recovery Code
            </strong>
            <p
              style={{
                margin: 0,
                fontSize: 13,
                color: 'var(--text-secondary)',
              }}
            >
              Use your Recovery Code on the login screen if you ever forget your
              PIN. Status:{' '}
              <strong>
                {authUser?.hasRecoveryCode ? 'Active' : 'Not yet generated'}
              </strong>
              . Generating a new code replaces any previous code.
            </p>
            <div>
              <button
                type="button"
                className="btn"
                onClick={() => void handleGenerateRecoveryCode()}
              >
                <KeyRound size={14} />
                {authUser?.hasRecoveryCode
                  ? 'Generate New Recovery Code'
                  : 'Create Recovery Code'}
              </button>
            </div>

            {newRecoveryCode && (
              <div
                style={{
                  background: '#0f172a',
                  color: '#f8fafc',
                  borderRadius: 8,
                  padding: '11px 13px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <code
                  style={{
                    fontSize: 15.5,
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    fontFamily:
                      'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                >
                  {newRecoveryCode}
                </code>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleCopyRecovery()}
                >
                  {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
