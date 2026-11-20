export type Operator = "+" | "-" | "×" | "÷";

export type CalcState = {
  display: string;
  accumulator: number | null;
  operator: Operator | null;
  waiting: boolean;
  expression: string;
  /** Raw digits typed since the last clear/operator/result — used for the secret PIN check. */
  typed: string;
  error: boolean;
};

export const initialCalc: CalcState = {
  display: "0",
  accumulator: null,
  operator: null,
  waiting: false,
  expression: "",
  typed: "",
  error: false,
};

const MAX_DIGITS = 12;

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return "Error";
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e12 || abs < 1e-9)) return n.toExponential(6).replace(/\.?0+e/, "e");
  const rounded = Math.round(n * 1e10) / 1e10;
  return String(rounded);
}

function compute(a: number, b: number, op: Operator): number {
  switch (op) {
    case "+": return a + b;
    case "-": return a - b;
    case "×": return a * b;
    case "÷": return b === 0 ? Number.NaN : a / b;
  }
}

export function inputDigit(s: CalcState, d: string): CalcState {
  if (s.error) s = initialCalc;
  if (s.waiting) return { ...s, display: d, waiting: false, typed: d };
  const digits = s.display.replace(/[-.]/g, "");
  if (digits.length >= MAX_DIGITS) return s;
  const display = s.display === "0" ? d : s.display === "-0" ? "-" + d : s.display + d;
  return { ...s, display, typed: s.typed + d };
}

export function inputDecimal(s: CalcState): CalcState {
  if (s.error) s = initialCalc;
  if (s.waiting) return { ...s, display: "0.", waiting: false, typed: "" };
  if (s.display.includes(".")) return s;
  return { ...s, display: s.display + ".", typed: "" };
}

export function clearAll(): CalcState {
  return initialCalc;
}

export function backspace(s: CalcState): CalcState {
  if (s.error || s.waiting) return s;
  const display = s.display.length <= 1 || (s.display.length === 2 && s.display.startsWith("-")) ? "0" : s.display.slice(0, -1);
  return { ...s, display, typed: s.typed.slice(0, -1) };
}

export function toggleSign(s: CalcState): CalcState {
  if (s.error) return s;
  if (s.display === "0") return s;
  const display = s.display.startsWith("-") ? s.display.slice(1) : "-" + s.display;
  return { ...s, display, typed: "" };
}

export function percent(s: CalcState): CalcState {
  if (s.error) return s;
  const v = parseFloat(s.display);
  const base = s.accumulator !== null && (s.operator === "+" || s.operator === "-") ? s.accumulator : 1;
  const result = base === 1 ? v / 100 : (base * v) / 100;
  return { ...s, display: formatNumber(result), waiting: false, typed: "" };
}

export function setOperator(s: CalcState, op: Operator): CalcState {
  if (s.error) return s;
  const v = parseFloat(s.display);
  if (s.operator && !s.waiting && s.accumulator !== null) {
    const r = compute(s.accumulator, v, s.operator);
    if (!Number.isFinite(r)) return { ...initialCalc, display: "Error", error: true };
    const disp = formatNumber(r);
    return { ...s, display: disp, accumulator: r, operator: op, waiting: true, expression: `${disp} ${op}`, typed: "" };
  }
  return { ...s, accumulator: v, operator: op, waiting: true, expression: `${formatNumber(v)} ${op}`, typed: "" };
}

export function equals(s: CalcState): CalcState {
  if (s.error || !s.operator || s.accumulator === null) return { ...s, typed: "" };
  const v = parseFloat(s.display);
  const r = compute(s.accumulator, v, s.operator);
  if (!Number.isFinite(r)) return { ...initialCalc, display: "Error", error: true };
  return {
    display: formatNumber(r),
    accumulator: null,
    operator: null,
    waiting: true,
    expression: `${formatNumber(s.accumulator)} ${s.operator} ${formatNumber(v)} =`,
    typed: "",
    error: false,
  };
}

/** The digits that count as a secret PIN attempt right now, or null. */
export function pinCandidate(s: CalcState, min = 4, max = 8): string | null {
  if (s.error || s.operator !== null || s.waiting) return null;
  if (!/^\d+$/.test(s.typed)) return null;
  if (s.typed !== s.display) return null;
  return s.typed.length >= min && s.typed.length <= max ? s.typed : null;
}
