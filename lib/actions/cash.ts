"use server";

import { revalidatePath } from "next/cache";
import { requireAuth, assertRegionAccess } from "@/lib/auth";
import { str, parseMoney } from "@/lib/format";
import { dbMessage, fail, safePath, succeed } from "./util";

function entryPath(bookId: string): string {
  return `/cash-book/${bookId}`;
}

export async function createCashEntry(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const bookId = str(formData.get("cash_book_id"));
  const back = safePath(str(formData.get("redirect_to")), entryPath(bookId));

  const { data: book } = await supabase
    .from("cash_books")
    .select("id,region_id,coa_code")
    .eq("id", bookId)
    .maybeSingle();

  if (!book) fail(back, "Buku kas tidak ditemukan.");
  assertRegionAccess(profile, book.region_id);

  const entryDate = str(formData.get("entry_date"));
  const description = str(formData.get("description"));
  const debit = parseMoney(formData.get("debit")) ?? 0;
  const credit = parseMoney(formData.get("credit")) ?? 0;
  const coa = str(formData.get("coa_code"));
  const ppnFlagRaw = str(formData.get("ppn_flag"));
  const pphJenis = str(formData.get("pph_jenis")) || "TIDAK_ADA";
  const postNow = str(formData.get("post_now")) === "1";

  if (!entryDate) fail(back, "Tanggal transaksi wajib diisi.");
  if (!description) fail(back, "Uraian wajib diisi.");
  if (!coa) fail(back, "Akun lawan (COA) wajib dipilih.");
  if ((debit > 0 && credit > 0) || (debit <= 0 && credit <= 0)) {
    fail(back, "Isi salah satu: debit atau kredit (tidak keduanya).");
  }

  const ppnFlag = ppnFlagRaw === "" ? null : ppnFlagRaw;
  const ppnAmount = parseMoney(formData.get("ppn_amount")) ?? 0;
  const ppnReason = str(formData.get("ppn_reason"));

  if (ppnFlag === "PPN" && ppnAmount <= 0) fail(back, "Transaksi ber-PPN wajib mengisi nilai PPN (PJK-04).");
  if (ppnFlag === "NON_PPN" && !ppnReason) fail(back, "Penjualan NON_PPN wajib disertai alasan (PJK-02).");

  const pph =
    pphJenis === "TIDAK_ADA"
      ? {
          pph_jenis: pphJenis,
          pph_arah: null,
          pph_dpp: null,
          pph_tarif: null,
          pph_amount: null,
          pph_bukti_no: null,
          pph_masa: null,
        }
      : {
          pph_jenis: pphJenis,
          pph_arah: str(formData.get("pph_arah")) || null,
          pph_dpp: parseMoney(formData.get("pph_dpp")),
          pph_tarif: parseMoney(formData.get("pph_tarif")),
          pph_amount: parseMoney(formData.get("pph_amount")),
          pph_bukti_no: str(formData.get("pph_bukti_no")) || null,
          pph_masa: str(formData.get("pph_masa")) || null,
        };

  if (pphJenis !== "TIDAK_ADA") {
    if (!pph.pph_arah || !pph.pph_dpp || pph.pph_tarif === null || !pph.pph_amount) {
      fail(back, "Data PPh tidak lengkap: arah, DPP, tarif, dan jumlah wajib diisi (PJK-05).");
    }
    if (!pph.pph_bukti_no || !pph.pph_masa) {
      fail(back, "Nomor bukti potong dan masa pajak wajib diisi (PJK-05).");
    }
  }

  const { data: inserted, error } = await supabase
    .from("cash_entries")
    .insert({
      region_id: book.region_id,
      cash_book_id: bookId,
      entry_date: entryDate,
      no_bukti: str(formData.get("no_bukti")) || null,
      event_code: str(formData.get("event_code")) || null,
      description,
      debit,
      credit,
      coa_code: coa,
      ppn_flag: ppnFlag,
      ppn_reason: ppnFlag === "NON_PPN" ? ppnReason : null,
      ppn_amount: ppnFlag === "PPN" ? ppnAmount : null,
      ...pph,
      status: "DRAFT",
      created_by: profile.id,
      updated_by: profile.id,
    })
    .select("id")
    .single();

  if (error || !inserted) fail(back, dbMessage(error?.message ?? "Gagal menyimpan transaksi."));

  if (postNow) {
    const { error: postError } = await supabase.rpc("post_cash_entry", { p_entry_id: inserted.id });
    if (postError) {
      revalidatePath("/cash-book");
      revalidatePath(back);
      fail(back, `Transaksi tersimpan sebagai draft, gagal posting: ${dbMessage(postError.message)}`);
    }
  }

  revalidatePath("/cash-book");
  revalidatePath(back.split("?")[0]);
  revalidatePath("/dashboard");
  succeed(back, postNow ? "Transaksi tersimpan dan dijurnal." : "Transaksi tersimpan sebagai draft.");
}

export async function updateCashEntry(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const id = str(formData.get("entry_id"));
  const bookId = str(formData.get("cash_book_id"));
  const back = safePath(str(formData.get("redirect_to")), entryPath(bookId));

  const { data: existing } = await supabase
    .from("cash_entries")
    .select("id,region_id,status,debit,credit")
    .eq("id", id)
    .maybeSingle();

  if (!existing) fail(back, "Transaksi tidak ditemukan.");
  assertRegionAccess(profile, existing.region_id);
  if (existing.status !== "DRAFT") fail(back, "Hanya transaksi DRAFT yang boleh diedit (INT-02).");

  const debit = parseMoney(formData.get("debit")) ?? 0;
  const credit = parseMoney(formData.get("credit")) ?? 0;
  if ((debit > 0 && credit > 0) || (debit <= 0 && credit <= 0)) {
    fail(back, "Isi salah satu: debit atau kredit (tidak keduanya).");
  }

  const ppnFlag = str(formData.get("ppn_flag"));
  const pphJenis = str(formData.get("pph_jenis")) || "TIDAK_ADA";

  const postNow = str(formData.get("post_now")) === "1";

  const { error } = await supabase
    .from("cash_entries")
    .update({
      entry_date: str(formData.get("entry_date")),
      no_bukti: str(formData.get("no_bukti")) || null,
      event_code: str(formData.get("event_code")) || null,
      description: str(formData.get("description")),
      debit,
      credit,
      coa_code: str(formData.get("coa_code")),
      ppn_flag: ppnFlag === "" ? null : ppnFlag,
      ppn_reason: str(formData.get("ppn_reason")) || null,
      ppn_amount: parseMoney(formData.get("ppn_amount")),
      pph_jenis: pphJenis,
      pph_arah: pphJenis === "TIDAK_ADA" ? null : str(formData.get("pph_arah")) || null,
      pph_dpp: pphJenis === "TIDAK_ADA" ? null : parseMoney(formData.get("pph_dpp")),
      pph_tarif: pphJenis === "TIDAK_ADA" ? null : parseMoney(formData.get("pph_tarif")),
      pph_amount: pphJenis === "TIDAK_ADA" ? null : parseMoney(formData.get("pph_amount")),
      pph_bukti_no: pphJenis === "TIDAK_ADA" ? null : str(formData.get("pph_bukti_no")) || null,
      pph_masa: pphJenis === "TIDAK_ADA" ? null : str(formData.get("pph_masa")) || null,
      updated_by: profile.id,
    })
    .eq("id", id);

  if (error) fail(back, dbMessage(error.message));

  if (postNow) {
    const { error: postError } = await supabase.rpc("post_cash_entry", { p_entry_id: id });
    if (postError) {
      revalidatePath(back.split("?")[0]);
      fail(back, `Draft tersimpan, gagal posting: ${dbMessage(postError.message)}`);
    }
  }

  revalidatePath(back.split("?")[0]);
  revalidatePath("/journals");
  succeed(back, postNow ? "Draft diperbarui dan dijurnal." : "Draft diperbarui.");
}

export async function postCashEntry(formData: FormData) {
  const { supabase } = await requireAuth();
  const id = str(formData.get("entry_id"));
  const back = safePath(str(formData.get("redirect_to")), "/cash-book");

  const { error } = await supabase.rpc("post_cash_entry", { p_entry_id: id });
  if (error) fail(back, dbMessage(error.message));

  revalidatePath(back.split("?")[0]);
  revalidatePath("/journals");
  revalidatePath("/dashboard");
  succeed(back, "Transaksi dijurnal.");
}

export async function voidCashEntry(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const id = str(formData.get("entry_id"));
  const back = safePath(str(formData.get("redirect_to")), "/cash-book");
  const reason = str(formData.get("reason"));

  if (reason.length < 5) fail(back, "Alasan void wajib diisi (minimal 5 karakter).");

  const { data: entry } = await supabase
    .from("cash_entries")
    .select("id,region_id,no_bukti")
    .eq("id", id)
    .maybeSingle();
  if (!entry) fail(back, "Transaksi tidak ditemukan.");
  assertRegionAccess(profile, entry.region_id);

  const { error } = await supabase.rpc("void_cash_entry", { p_entry_id: id, p_reason: reason });
  if (error) fail(back, dbMessage(error.message));

  const { logAudit } = await import("@/lib/audit");
  await logAudit({
    action: "VOID_CASH_ENTRY",
    tableName: "cash_entries",
    recordId: id,
    regionId: entry.region_id,
    actorId: profile.id,
    actorEmail: profile.email,
    note: reason,
  });

  revalidatePath(back.split("?")[0]);
  revalidatePath("/journals");
  succeed(back, "Transaksi di-void dan jurnal balik dibuat.");
}

export async function createCashBook(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  if (profile.role !== "SYSADMIN") fail("/master/settings", "Hanya Sysadmin yang dapat membuat buku kas.");
  const back = "/master/settings";

  const regionId = str(formData.get("region_id"));
  const coa = str(formData.get("coa_code"));
  const opening = parseMoney(formData.get("opening_balance")) ?? 0;
  const openingDate = str(formData.get("opening_date")) || "2026-01-01";
  const name = str(formData.get("name"));

  if (!regionId || !coa || !name) fail(back, "Daerah, akun kas/bank, dan nama buku wajib diisi.");

  const { error } = await supabase.from("cash_books").insert({
    region_id: regionId,
    coa_code: coa,
    name,
    opening_balance: opening,
    opening_date: openingDate,
    created_by: profile.id,
    updated_by: profile.id,
  });

  if (error) fail(back, dbMessage(error.message));
  revalidatePath("/cash-book");
  revalidatePath(back);
  succeed(back, `Buku kas ${name} dibuat.`);
}

export async function updateCashBookOpening(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  if (profile.role !== "SYSADMIN") fail("/master/settings", "Hanya Sysadmin yang dapat mengubah saldo awal.");
  const id = str(formData.get("book_id"));
  const opening = parseMoney(formData.get("opening_balance")) ?? 0;
  const openingDate = str(formData.get("opening_date"));

  const { error } = await supabase
    .from("cash_books")
    .update({ opening_balance: opening, opening_date: openingDate || undefined, updated_by: profile.id })
    .eq("id", id);
  if (error) fail("/master/settings", dbMessage(error.message));

  revalidatePath("/master/settings");
  revalidatePath("/cash-book");
  succeed("/master/settings", "Saldo awal diperbarui (KAS-05).");
}

export async function createRegion(formData: FormData) {
  const { profile } = await requireAuth();
  if (profile.role !== "SYSADMIN") fail("/master/settings", "Akses ditolak.");
  const supabase = await (await import("@/lib/supabase/server")).createClient();
  const regionId = str(formData.get("region_id"));
  const code = str(formData.get("region_code")).toUpperCase();
  const name = str(formData.get("name"));
  const taxId = str(formData.get("tax_id")).replace(/\D/g, "");
  const nitku = str(formData.get("nitku")) || null;

  if (!regionId) fail("/master/settings", "Pilih daerah terlebih dahulu.");
  if (!name) fail("/master/settings", "Nama daerah wajib diisi.");
  if (code && !/^[A-Z]{3}$/.test(code)) fail("/master/settings", "region_code harus 3 huruf (EVT-01).");
  if (taxId && taxId.length !== 16) fail("/master/settings", "NPWP harus 16 digit numerik (PJK-08).");

  const patch: Record<string, unknown> = {
    name,
    tax_id: taxId || null,
    nitku,
    updated_by: profile.id,
  };
  // Mengisi kode untuk placeholder TBD-1 sekaligus mengaktifkan daerah.
  if (code) {
    patch.region_code = code;
    patch.is_placeholder = false;
    patch.is_active = true;
  }

  const { error } = await supabase.from("regions").update(patch).eq("id", regionId);

  if (error) fail("/master/settings", dbMessage(error.message));
  revalidatePath("/", "layout");
  succeed("/master/settings", `Daerah ${code || name} diperbarui.`);
}
