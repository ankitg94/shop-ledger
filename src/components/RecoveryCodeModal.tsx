import { useState } from 'react';
import { Check, Copy, KeyRound, ShieldAlert } from 'lucide-react';

interface RecoveryCodeModalProps {
  recoveryCode: string;
  onConfirmSaved: () => void;
}

export function RecoveryCodeModal({
  recoveryCode,
  onConfirmSaved,
}: RecoveryCodeModalProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(recoveryCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card" style={{ maxWidth: 440 }}>
        <div className="modal-header">
          <h3
            className="modal-title"
            style={{ display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <KeyRound size={17} color="#0f766e" />
            Save Your Recovery Code
          </h3>
        </div>
        <div
          className="modal-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div
            style={{
              display: 'flex',
              gap: 9,
              alignItems: 'flex-start',
              background: 'var(--warning-soft)',
              color: 'var(--warning-ink)',
              padding: '10px 12px',
              borderRadius: 8,
              fontSize: 12.5,
            }}
          >
            <ShieldAlert size={17} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Write this code down or save it in your phone notes. You will need
              it if you ever use <strong>Forgot PIN / Password</strong>. It is
              only shown once.
            </span>
          </div>

          <div
            style={{
              background: '#0f172a',
              color: '#f8fafc',
              borderRadius: 9,
              padding: '14px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <code
              style={{
                fontSize: 18,
                fontWeight: 700,
                letterSpacing: '0.08em',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}
            >
              {recoveryCode}
            </code>
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleCopy}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={onConfirmSaved}
          >
            I Saved This Code — Continue
          </button>
        </div>
      </div>
    </div>
  );
}
