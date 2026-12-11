import type { BattleOperator } from '../types/game';

export interface EvaluationSuccess {
  ok: true;
  value: number;
  formatted: string;
  normalizedExpression: string;
  primaryOperator: BattleOperator;
}

export interface EvaluationError {
  ok: false;
  code: 'EMPTY' | 'SYNTAX' | 'DIV_ZERO' | 'OVERFLOW' | 'INVALID_NUMBER';
  message: string;
}

export type EvaluationResult = EvaluationSuccess | EvaluationError;

type Token =
  | { type: 'number'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'percent' };

const MAX_MAGNITUDE = 1e15;

export function normalizeDisplayOperator(op: string): '+' | '-' | '*' | '/' {
  if (op === '×' || op === 'x' || op === 'X') return '*';
  if (op === '÷') return '/';
  if (op === '+' || op === '-' || op === '*' || op === '/') return op;
  return '+';
}

export function toDisplayExpression(raw: string): string {
  return raw
    .replace(/\*/g, ' × ')
    .replace(/\//g, ' ÷ ')
    .replace(/\+/g, ' + ')
    .replace(/(?<=\d|%)\-/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatNumberResult(num: number): string {
  if (!Number.isFinite(num)) return 'ERROR';
  const cleanZero = Object.is(num, -0) || Math.abs(num) < 1e-12 ? 0 : num;
  const rounded = Number(cleanZero.toPrecision(12));

  if (Math.abs(rounded) >= 1e10 || (rounded !== 0 && Math.abs(rounded) < 1e-6)) {
    return rounded.toExponential(4).replace('+', '');
  }
  return rounded.toLocaleString('en-US', {
    maximumFractionDigits: 8,
    useGrouping: false,
  });
}

function tokenize(expr: string): Token[] | null {
  const sanitized = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');

  if (!sanitized) return [];

  const tokens: Token[] = [];
  let i = 0;

  while (i < sanitized.length) {
    const ch = sanitized[i];

    // Determine if '-' or '+' is unary sign
    const prev = tokens[tokens.length - 1];
    const expectsUnary = !prev || prev.type === 'op';

    if ((ch === '-' || ch === '+') && expectsUnary) {
      let numStr = ch;
      i++;
      let hasDigit = false;
      let hasDot = false;
      while (i < sanitized.length) {
        const c = sanitized[i];
        if (c >= '0' && c <= '9') {
          hasDigit = true;
          numStr += c;
          i++;
        } else if (c === '.' && !hasDot) {
          hasDot = true;
          numStr += c;
          i++;
        } else {
          break;
        }
      }
      if (!hasDigit) return null;
      const val = Number(numStr);
      if (!Number.isFinite(val)) return null;
      tokens.push({ type: 'number', value: val });
      continue;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let hasDigit = false;
      let hasDot = false;
      while (i < sanitized.length) {
        const c = sanitized[i];
        if (c >= '0' && c <= '9') {
          hasDigit = true;
          numStr += c;
          i++;
        } else if (c === '.' && !hasDot) {
          hasDot = true;
          numStr += c;
          i++;
        } else {
          break;
        }
      }
      if (!hasDigit) return null;
      const val = Number(numStr);
      if (!Number.isFinite(val)) return null;
      tokens.push({ type: 'number', value: val });
      continue;
    }

    if (ch === '%') {
      if (!prev || (prev.type !== 'number' && prev.type !== 'percent')) return null;
      tokens.push({ type: 'percent' });
      i++;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      if (!prev || prev.type === 'op') return null;
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    return null;
  }

  const last = tokens[tokens.length - 1];
  if (last && last.type === 'op') return null;

  return tokens;
}

/**
 * Evaluates a mathematical expression safely without eval() or Function().
 * Respects operator precedence (* and / before + and -) and postfix %.
 */
export function evaluateExpression(rawInput: string): EvaluationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, code: 'EMPTY', message: 'Introduce una operación primero.' };
  }

  const tokens = tokenize(trimmed);
  if (!tokens || tokens.length === 0) {
    return { ok: false, code: 'SYNTAX', message: 'EXPRESIÓN INCOMPLETA O INVÁLIDA' };
  }

  // Collapse postfix '%' tokens
  const collapsed: Array<{ type: 'number'; value: number } | { type: 'op'; value: '+' | '-' | '*' | '/' }> = [];
  for (const tok of tokens) {
    if (tok.type === 'percent') {
      const top = collapsed[collapsed.length - 1];
      if (!top || top.type !== 'number') {
        return { ok: false, code: 'SYNTAX', message: 'USO INVÁLIDO DE PORCENTAJE' };
      }
      top.value = top.value / 100;
    } else {
      collapsed.push(tok);
    }
  }

  // Track operators used to determine battle style
  const operators = collapsed
    .filter((t): t is { type: 'op'; value: '+' | '-' | '*' | '/' } => t.type === 'op')
    .map((t) => t.value);

  let primaryOperator: BattleOperator = 'single';
  if (operators.length > 0) {
    // Prefer last high-precedence operator if present, otherwise last operator
    const high = operators.filter((o) => o === '*' || o === '/');
    primaryOperator = high.length > 0 ? high[high.length - 1] : operators[operators.length - 1];
  }

  // Pass 1: Multiplication and Division left-to-right
  const pass1: Array<{ type: 'number'; value: number } | { type: 'op'; value: '+' | '-' }> = [];
  let idx = 0;
  while (idx < collapsed.length) {
    const current = collapsed[idx];
    if (current.type === 'op' && (current.value === '*' || current.value === '/')) {
      const left = pass1.pop();
      const right = collapsed[idx + 1];
      if (!left || left.type !== 'number' || !right || right.type !== 'number') {
        return { ok: false, code: 'SYNTAX', message: 'ERROR DE SINTAXIS' };
      }
      if (current.value === '/' && Math.abs(right.value) < 1e-15) {
        return {
          ok: false,
          code: 'DIV_ZERO',
          message: 'DIVISIÓN ENTRE CERO: GRIETA INESTABLE',
        };
      }
      const res = current.value === '*' ? left.value * right.value : left.value / right.value;
      if (!Number.isFinite(res)) {
        return { ok: false, code: 'OVERFLOW', message: 'DESBORDAMIENTO NUMÉRICO' };
      }
      pass1.push({ type: 'number', value: res });
      idx += 2;
    } else {
      pass1.push(current as { type: 'number'; value: number } | { type: 'op'; value: '+' | '-' });
      idx += 1;
    }
  }

  // Pass 2: Addition and Subtraction left-to-right
  if (pass1.length === 0 || pass1[0].type !== 'number') {
    return { ok: false, code: 'SYNTAX', message: 'ERROR DE EVALUACIÓN' };
  }

  let total = pass1[0].value;
  for (let i = 1; i < pass1.length; i += 2) {
    const opTok = pass1[i];
    const rightTok = pass1[i + 1];
    if (!opTok || opTok.type !== 'op' || !rightTok || rightTok.type !== 'number') {
      return { ok: false, code: 'SYNTAX', message: 'ERROR DE SINTAXIS' };
    }
    total = opTok.value === '+' ? total + rightTok.value : total - rightTok.value;
  }

  if (Number.isNaN(total)) {
    return { ok: false, code: 'INVALID_NUMBER', message: 'RESULTADO INDETERMINADO' };
  }
  if (!Number.isFinite(total) || Math.abs(total) > MAX_MAGNITUDE) {
    return {
      ok: false,
      code: 'OVERFLOW',
      message: 'MAGNITUD EXCESIVA: LÍMITE DEL NÚCLEO SUPERADO',
    };
  }

  const cleanTotal = Number((Object.is(total, -0) || Math.abs(total) < 1e-12 ? 0 : total).toPrecision(12));

  return {
    ok: true,
    value: cleanTotal,
    formatted: formatNumberResult(cleanTotal),
    normalizedExpression: toDisplayExpression(trimmed),
    primaryOperator,
  };
}

/**
 * Toggles the sign of the last numeric operand in an expression string.
 */
export function toggleSignInExpression(expr: string): string {
  if (!expr) return '-';
  const m = expr.match(/^(.*?)(\d*\.?\d*%?)$/);
  if (!m) return expr;

  const [, head, numPart] = m;
  if (!numPart) {
    if (head.endsWith('-')) {
      const beforeMinus = head.slice(0, -1).trimEnd();
      const prevChar = beforeMinus.slice(-1);
      if (!beforeMinus || /[+\-*/×÷]/.test(prevChar)) {
        return head.slice(0, -1);
      }
    }
    return `${head}-`;
  }

  // Check if the '-' immediately before numPart is a unary negative sign
  if (head.endsWith('-')) {
    const beforeMinus = head.slice(0, -1).trimEnd();
    const prevChar = beforeMinus.slice(-1);
    if (!beforeMinus || /[+\-*/×÷]/.test(prevChar)) {
      return `${head.slice(0, -1)}${numPart}`;
    }
  }

  return `${head}-${numPart}`;
}

/**
 * Pure deterministic key-transition step for shared & solo calculator state.
 */
export function applyCalculatorKey(
  prevExpr: string,
  prevResult: string | null,
  key: string
): { expression: string; resultPreview: string | null } {
  if (key === 'C') {
    return { expression: '', resultPreview: null };
  }

  if (key === 'DEL') {
    return { expression: prevExpr.slice(0, -1), resultPreview: null };
  }

  if (key === 'SIGN') {
    return { expression: toggleSignInExpression(prevExpr), resultPreview: null };
  }

  const isOp = key === '+' || key === '-' || key === '*' || key === '/';
  let base = prevExpr;
  if (prevResult !== null) {
    base = isOp ? prevResult : '';
  }

  if (base.length >= 42) {
    return { expression: base, resultPreview: null };
  }

  if (isOp) {
    if (!base) {
      return { expression: key === '-' ? '-' : `0${key}`, resultPreview: null };
    }
    const lastChar = base.slice(-1);
    if (lastChar === '+' || lastChar === '-' || lastChar === '*' || lastChar === '/') {
      if (key === '-' && lastChar !== '-') {
        return { expression: `${base}-`, resultPreview: null };
      }
      return { expression: `${base.slice(0, -1)}${key}`, resultPreview: null };
    }
    return { expression: `${base}${key}`, resultPreview: null };
  }

  if (key === '.') {
    const lastNum = base.split(/[+\-*/]/).pop() ?? '';
    if (lastNum.includes('.')) return { expression: base, resultPreview: null };
    if (!lastNum) return { expression: `${base}0.`, resultPreview: null };
    return { expression: `${base}.`, resultPreview: null };
  }

  if (key === '%') {
    if (!base || /[+\-*/.%]$/.test(base)) return { expression: base, resultPreview: null };
    return { expression: `${base}%`, resultPreview: null };
  }

  return { expression: `${base}${key}`, resultPreview: null };
}
