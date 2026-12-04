import "server-only";
import type { TrialBalanceRow } from "./types";
import type { createClient } from "./supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

function numeric<T extends Record<string, unknown>>(row: T, keys: (keyof T)[]): T {
  const copy = { ...row };
  for (const key of keys) {
    const value = copy[key];
    if (typeof value === "string" && value !== "") {
      (copy as Record<string, unknown>)[key as string] = Number(value);
    }
  }
  return copy;
}

export async function loadTrialBalance(
  supabase: Db,
  regionId: string | null,
  year: number,
  month: number,
): Promise<TrialBalanceRow[]> {
  const { data, error } = await supabase.rpc("report_trial_balance", {
    p_region: regionId,
    p_year: year,
    p_month: month,
  });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: Record<string, unknown>) =>
    numeric(row, ["opening", "mut_debit", "mut_credit", "ending"]),
  ) as TrialBalanceRow[];
}

export async function loadLedger(
  supabase: Db,
  regionId: string | null,
  year: number,
  month: number,
  coa: string,
) {
  const { data, error } = await supabase.rpc("report_ledger", {
    p_region: regionId,
    p_year: year,
    p_month: month,
    p_coa: coa,
  });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: Record<string, unknown>) =>
    numeric(row, ["debit", "credit", "balance"]),
  );
}

export async function loadCashBookLedger(
  supabase: Db,
  bookId: string,
  from: string,
  to: string,
) {
  const { data, error } = await supabase.rpc("cash_book_ledger", {
    p_book_id: bookId,
    p_from: from,
    p_to: to,
  });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: Record<string, unknown>) =>
    numeric(row, ["debit", "credit", "balance"]),
  );
}

export async function loadPpn(supabase: Db, regionId: string | null, year: number) {
  const { data, error } = await supabase.rpc("report_ppn", { p_region: regionId, p_year: year });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: Record<string, unknown>) =>
    numeric(row, ["ppn_keluaran", "ppn_masukan", "omzet", "dpp_faktur", "ppn_faktur"]),
  );
}

export async function loadPph(supabase: Db, regionId: string | null, year: number) {
  const { data, error } = await supabase.rpc("report_pph", { p_region: regionId, p_year: year });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: Record<string, unknown>) => numeric(row, ["dpp", "pph"]));
}

export async function loadPoSummary(supabase: Db, regionId: string | null) {
  const { data, error } = await supabase.rpc("report_po_summary", { p_region: regionId });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: Record<string, unknown>) =>
    numeric(row, ["nilai_belum_lunas"]),
  );
}

