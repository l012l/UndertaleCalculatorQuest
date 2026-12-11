import { describe, it, expect } from 'vitest';
import { applyCalculatorKey, evaluateExpression, toggleSignInExpression } from './mathEngine';

describe('mathEngine', () => {
  it('respects operator precedence (* and / before + and -)', () => {
    const res = evaluateExpression('10 + 5 * 4 - 6 / 2');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value).toBe(27);
      expect(res.formatted).toBe('27');
    }
  });

  it('handles display multiplication and division symbols', () => {
    const res = evaluateExpression('125 × 24');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value).toBe(3000);
      expect(res.primaryOperator).toBe('*');
    }
  });

  it('prevents division by zero cleanly', () => {
    const res = evaluateExpression('45 ÷ 0');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('DIV_ZERO');
    }
  });

  it('handles percentages and decimals without IEEE float drift', () => {
    const dec = evaluateExpression('0.1 + 0.2');
    expect(dec.ok).toBe(true);
    if (dec.ok) {
      expect(dec.value).toBe(0.3);
      expect(dec.formatted).toBe('0.3');
    }

    const pct = evaluateExpression('200 * 25%');
    expect(pct.ok).toBe(true);
    if (pct.ok) {
      expect(pct.value).toBe(50);
    }
  });

  it('handles negative numbers and overflow safely', () => {
    const neg = evaluateExpression('-18 × 3');
    expect(neg.ok).toBe(true);
    if (neg.ok) {
      expect(neg.value).toBe(-54);
    }

    const ov = evaluateExpression('999999999 * 999999999');
    expect(ov.ok).toBe(false);
    if (!ov.ok) {
      expect(ov.code).toBe('OVERFLOW');
    }
  });

  it('toggles sign on trailing operand', () => {
    expect(toggleSignInExpression('12 + 5')).toBe('12 + -5');
    expect(toggleSignInExpression('12 + -5')).toBe('12 + 5');
    expect(toggleSignInExpression('42')).toBe('-42');
    expect(toggleSignInExpression('-42')).toBe('42');
  });

  it('applies calculator keys deterministically', () => {
    let state: { expression: string; resultPreview: string | null } = {
      expression: '',
      resultPreview: null,
    };
    for (const k of ['1', '2', '5', '*', '2', '4']) {
      state = applyCalculatorKey(state.expression, state.resultPreview, k);
    }
    expect(state.expression).toBe('125*24');
    state = applyCalculatorKey(state.expression, '3000', '+');
    expect(state.expression).toBe('3000+');
    state = applyCalculatorKey(state.expression, null, 'C');
    expect(state).toEqual({ expression: '', resultPreview: null });
  });
});
