import { useState } from 'react';
import { Calculator, Delete } from 'lucide-react';
import { computeUnitRateFromPack } from '../store/shopLogic';

interface MiniCalculatorProps {
  onApplyValue?: (target: 'cost' | 'retail' | 'wholesale', value: string) => void;
  packUnit?: string;
  unitsPerPack?: number;
  unitLabel?: string;
}

/** Evaluates basic arithmetic (+, -, *, /, %) safely without eval(). */
function evaluateExpression(raw: string): number | null {
  const cleaned = raw.replace(/×/g, '*').replace(/÷/g, '/').trim();
  if (!cleaned || !/^[0-9+\-*/.%()\s]+$/.test(cleaned)) {
    return null;
  }

  // Tokenize numbers and operators
  const tokens: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (ch === ' ') {
      i++;
      continue;
    }
    if ('+-*/%()'.includes(ch)) {
      // Handle unary minus at start or after operator/(
      const prev = tokens[tokens.length - 1];
      if (
        ch === '-' &&
        (tokens.length === 0 ||
          (prev !== undefined && '+-*/%('.includes(prev)))
      ) {
        let num = '-';
        i++;
        while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
          num += cleaned[i++];
        }
        if (num === '-') return null;
        tokens.push(num);
        continue;
      }
      tokens.push(ch);
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        num += cleaned[i++];
      }
      tokens.push(num);
      continue;
    }
    return null;
  }

  let pos = 0;
  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (
      pos < tokens.length &&
      (tokens[pos] === '*' || tokens[pos] === '/' || tokens[pos] === '%')
    ) {
      const op = tokens[pos++];
      const rhs = parseFactor();
      if (op === '*') val *= rhs;
      else if (op === '/') {
        if (rhs === 0) throw new Error('Division by zero');
        val /= rhs;
      } else {
        val = (val * rhs) / 100;
      }
    }
    return val;
  };

  const parseFactor = (): number => {
    const tok = tokens[pos];
    if (tok === '(') {
      pos++;
      const val = parseExpr();
      if (tokens[pos] !== ')') throw new Error('Unmatched parenthesis');
      pos++;
      return val;
    }
    pos++;
    const n = Number(tok);
    if (!Number.isFinite(n)) throw new Error('Invalid number');
    return n;
  };

  try {
    const result = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(result)) return null;
    return Math.round((result + Number.EPSILON) * 100) / 100;
  } catch {
    return null;
  }
}

export function MiniCalculator({
  onApplyValue,
  packUnit,
  unitsPerPack,
  unitLabel,
}: MiniCalculatorProps) {
  const [expr, setExpr] = useState('');
  const [error, setError] = useState(false);

  const preview = expr ? evaluateExpression(expr) : null;

  const append = (ch: string) => {
    setError(false);
    setExpr((prev) => {
      if (
        prev === '' &&
        ['+', '×', '÷', '%'].includes(ch)
      ) {
        return prev;
      }
      return prev + ch;
    });
  };

  const handleEquals = () => {
    if (!expr) return;
    const res = evaluateExpression(expr);
    if (res === null) {
      setError(true);
      return;
    }
    setError(false);
    setExpr(String(res));
  };

  const handleClear = () => {
    setError(false);
    setExpr('');
  };

  const handleBackspace = () => {
    setError(false);
    setExpr((prev) => prev.slice(0, -1));
  };

  const activeNumericString =
    preview !== null
      ? String(preview)
      : expr && Number.isFinite(Number(expr))
        ? expr
        : null;

  const packCount =
    unitsPerPack && Number.isFinite(unitsPerPack) && unitsPerPack > 1
      ? unitsPerPack
      : 0;
  const perUnitFromPack =
    activeNumericString !== null && packCount > 1
      ? String(computeUnitRateFromPack(Number(activeNumericString), packCount))
      : null;

  const keys: Array<{
    label: string;
    action: () => void;
    tone?: 'op' | 'eq' | 'clear';
  }> = [
    { label: 'C', action: handleClear, tone: 'clear' },
    { label: '÷', action: () => append('÷'), tone: 'op' },
    { label: '×', action: () => append('×'), tone: 'op' },
    { label: '⌫', action: handleBackspace, tone: 'op' },
    { label: '7', action: () => append('7') },
    { label: '8', action: () => append('8') },
    { label: '9', action: () => append('9') },
    { label: '-', action: () => append('-'), tone: 'op' },
    { label: '4', action: () => append('4') },
    { label: '5', action: () => append('5') },
    { label: '6', action: () => append('6') },
    { label: '+', action: () => append('+'), tone: 'op' },
    { label: '1', action: () => append('1') },
    { label: '2', action: () => append('2') },
    { label: '3', action: () => append('3') },
    { label: '%', action: () => append('%'), tone: 'op' },
    { label: '0', action: () => append('0') },
    { label: '00', action: () => append('00') },
    { label: '.', action: () => append('.') },
    { label: '=', action: handleEquals, tone: 'eq' },
  ];

  return (
    <div className="calc-panel">
      <div className="calc-header">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Calculator size={14} color="var(--primary)" />
          Quick Calculator
        </span>
      </div>

      <div className="calc-display">
        <input
          className="calc-input tabular"
          value={expr}
          onChange={(e) => {
            setError(false);
            setExpr(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleEquals();
            }
          }}
          placeholder="e.g. 360÷20"
          aria-label="Calculator expression"
        />
        <div
          className="calc-preview tabular"
          style={{ color: error ? 'var(--danger)' : undefined }}
        >
          {error
            ? 'Invalid expression'
            : preview !== null
              ? `= ${preview}`
              : '0'}
        </div>
      </div>

      <div className="calc-grid">
        {keys.map((k) => (
          <button
            key={k.label}
            type="button"
            className={`calc-key ${k.tone ? `calc-key-${k.tone}` : ''}`}
            onClick={k.action}
            title={k.label === '⌫' ? 'Backspace' : undefined}
          >
            {k.label === '⌫' ? <Delete size={14} /> : k.label}
          </button>
        ))}
      </div>

      {onApplyValue && (
        <div className="calc-apply-row">
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Use result:
          </span>
          <div
            className="calc-apply-buttons"
            style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}
          >
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: '3px 7px', fontSize: 11 }}
              disabled={activeNumericString === null}
              onClick={() =>
                activeNumericString !== null &&
                onApplyValue('cost', activeNumericString)
              }
            >
              → Cost
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: '3px 7px', fontSize: 11 }}
              disabled={activeNumericString === null}
              onClick={() =>
                activeNumericString !== null &&
                onApplyValue('retail', activeNumericString)
              }
            >
              → Retail
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: '3px 7px', fontSize: 11 }}
              disabled={activeNumericString === null}
              onClick={() =>
                activeNumericString !== null &&
                onApplyValue('wholesale', activeNumericString)
              }
            >
              → WS
            </button>
          </div>

          {packCount > 1 && (
            <>
              <span
                style={{
                  fontSize: 11,
                  color: 'var(--primary-ink)',
                  marginTop: 4,
                  fontWeight: 600,
                }}
              >
                Per {unitLabel || 'unit'} (÷ {packCount}{' '}
                {packUnit || 'bori/peti'}
                {perUnitFromPack !== null ? ` = ${perUnitFromPack}` : ''}):
              </span>
              <div
                className="calc-apply-buttons"
                style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}
              >
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '3px 7px', fontSize: 11 }}
                  disabled={perUnitFromPack === null}
                  onClick={() =>
                    perUnitFromPack !== null &&
                    onApplyValue('cost', perUnitFromPack)
                  }
                >
                  ÷{packCount} → Cost
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '3px 7px', fontSize: 11 }}
                  disabled={perUnitFromPack === null}
                  onClick={() =>
                    perUnitFromPack !== null &&
                    onApplyValue('retail', perUnitFromPack)
                  }
                >
                  ÷{packCount} → Retail
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '3px 7px', fontSize: 11 }}
                  disabled={perUnitFromPack === null}
                  onClick={() =>
                    perUnitFromPack !== null &&
                    onApplyValue('wholesale', perUnitFromPack)
                  }
                >
                  ÷{packCount} → WS
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
