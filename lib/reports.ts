import type { NormalBalance, TrialBalanceRow } from "./types";

export function tbNumber(row: TrialBalanceRow, key: "opening" | "mut_debit" | "mut_credit" | "ending"): number {
  const value = row[key];
  return typeof value === "number" ? value : Number(value ?? 0);
}

/** Nilai menurut saldo normal akun (K menjadi positif bila bersaldo kredit). */
export function natural(row: TrialBalanceRow, value: number, normal: NormalBalance = row.normal_balance): number {
  return normal === "K" ? -value : value;
}

export type Totals = { opening: number; mut_debit: number; mut_credit: number; ending: number };
const ZERO: Totals = { opening: 0, mut_debit: 0, mut_credit: 0, ending: 0 };

/** Rollup saldo header dari seluruh akun posting di bawahnya. */
export function rollups(rows: TrialBalanceRow[]): Map<string, Totals> {
  const byParent = new Map<string, TrialBalanceRow[]>();
  const byCode = new Map<string, TrialBalanceRow>();

  for (const row of rows) {
    byCode.set(row.coa_code, row);
    if (row.parent_code) {
      const list = byParent.get(row.parent_code) ?? [];
      list.push(row);
      byParent.set(row.parent_code, list);
    }
  }

  const memo = new Map<string, Totals>();
  const visiting = new Set<string>();

  const calc = (code: string): Totals => {
    const cached = memo.get(code);
    if (cached) return cached;
    if (visiting.has(code)) return ZERO;
    visiting.add(code);

    const row = byCode.get(code);
    const own: Totals = row
      ? {
          opening: tbNumber(row, "opening"),
          mut_debit: tbNumber(row, "mut_debit"),
          mut_credit: tbNumber(row, "mut_credit"),
          ending: tbNumber(row, "ending"),
        }
      : { ...ZERO };

    if (row?.is_posting) {
      memo.set(code, own);
      visiting.delete(code);
      return own;
    }

    for (const child of byParent.get(code) ?? []) {
      const sub = calc(child.coa_code);
      own.opening += sub.opening;
      own.mut_debit += sub.mut_debit;
      own.mut_credit += sub.mut_credit;
      own.ending += sub.ending;
    }

    memo.set(code, own);
    visiting.delete(code);
    return own;
  };

  for (const row of rows) calc(row.coa_code);
  return memo;
}

export function sumEnding(rows: TrialBalanceRow[], prefix: string): number {
  return rows
    .filter((r) => r.is_posting && r.coa_code.startsWith(prefix))
    .reduce((sum, r) => sum + tbNumber(r, "ending"), 0);
}

export type FinancialSummary = {
  revenue: number;
  otherIncome: number;
  cogs: number;
  admin: number;
  otherExpense: number;
  grossProfit: number;
  operatingProfit: number;
  netProfit: number;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  currentProfit: number;
  balanceDifference: number;
};

export function summarize(rows: TrialBalanceRow[]): FinancialSummary {
  const revenue = -sumEnding(rows, "4-");
  const otherIncome = -sumEnding(rows, "8-");
  const cogs = sumEnding(rows, "5-");
  const admin = sumEnding(rows, "6-");
  const otherExpense = sumEnding(rows, "9-");

  const grossProfit = revenue - cogs;
  const operatingProfit = grossProfit - admin;
  const netProfit = operatingProfit + otherIncome - otherExpense;

  const totalAssets = sumEnding(rows, "1-");
  const totalLiabilities = -sumEnding(rows, "2-");
  const totalEquity = -sumEnding(rows, "3-");
  const currentProfit = -(sumEnding(rows, "4-") + sumEnding(rows, "5-") + sumEnding(rows, "6-") + sumEnding(rows, "8-") + sumEnding(rows, "9-"));

  return {
    revenue,
    otherIncome,
    cogs,
    admin,
    otherExpense,
    grossProfit,
    operatingProfit,
    netProfit,
    totalAssets,
    totalLiabilities,
    totalEquity,
    currentProfit,
    balanceDifference: totalAssets - (totalLiabilities + totalEquity + currentProfit),
  };
}

export function postingRows(rows: TrialBalanceRow[], prefix?: string): TrialBalanceRow[] {
  return rows.filter(
    (r) => r.is_posting && (prefix ? r.coa_code.startsWith(prefix) : true),
  );
}

export function nonzero(rows: TrialBalanceRow[]): TrialBalanceRow[] {
  return rows.filter((r) => tbNumber(r, "ending") !== 0 || tbNumber(r, "mut_debit") !== 0 || tbNumber(r, "mut_credit") !== 0 || tbNumber(r, "opening") !== 0);
}
