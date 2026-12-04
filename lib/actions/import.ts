"use server";

import ExcelJS from "exceljs";
import { revalidatePath } from "next/cache";
import { requireAuth, assertRegionAccess } from "@/lib/auth";
import { HEADER_MAP, TEMPLATE_VERSION, IMPORT_COLUMNS } from "@/lib/import-template";
import { dbMessage, fail, succeed } from "./util";
import { parseMoney, str } from "@/lib/format";
import { logAudit } from "@/lib/audit";

type RowError = { field: string; message: string };

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const obj = value as unknown as Record<string, unknown>;
    if (typeof obj.text === "string") return obj.text.trim();
    if (typeof obj.result === "string" || typeof obj.result === "number") return String(obj.result).trim();
    if (Array.isArray(obj.richText)) {
      return (obj.richText as { text: string }[]).map((r) => r.text).join("").trim();
    }
    if (typeof obj.hyperlink === "string") return obj.hyperlink;
    return "";
  }
  return String(value).trim();
}

function parseDateCell(value: ExcelJS.CellValue): string | null {
  if (value instanceof Date) {
    const d = new Date(value.getTime() + 7 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  }
  const text = cellText(value);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const m = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day) {
      return d.toISOString().slice(0, 10);
    }
    return null;
  }
  const serial = Number(text);
  if (Number.isFinite(serial) && serial > 25569 && serial < 80000) {
    return new Date((serial - 25569) * 86400000).toISOString().slice(0, 10);
  }
  return null;
}

export async function uploadImport(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const bookId = str(formData.get("cash_book_id"));
  const file = formData.get("file");

  const { data: book } = await supabase
    .from("cash_books")
    .select("id,region_id,coa_code,name")
    .eq("id", bookId)
    .maybeSingle();
  if (!book) fail("/import", "Buku kas tidak ditemukan.");
  assertRegionAccess(profile, book.region_id);

  if (!(file instanceof File) || file.size === 0) fail("/import", "Pilih file Excel terlebih dahulu.");
  if (!/\.(xlsx|xlsm)$/i.test(file.name)) fail("/import", "Gunakan file .xlsx sesuai template.");

  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(await file.arrayBuffer());
  } catch {
    fail("/import", "File Excel tidak dapat dibaca.");
  }

  const ws = wb.worksheets[0];
  if (!ws) fail("/import", "File tidak memiliki sheet.");

  const norm = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

  // Cari baris header (template punya judul/petunjuk di atas header).
  let headerRowNumber = 0;
  for (let r = 1; r <= 10; r += 1) {
    let matches = 0;
    ws.getRow(r).eachCell((cell) => {
      if (HEADER_MAP[norm(cellText(cell.value))]) matches += 1;
    });
    if (matches >= 2) {
      headerRowNumber = r;
      break;
    }
  }
  if (!headerRowNumber) {
    fail("/import", "Baris header tidak ditemukan. Gunakan template resmi (unduh dari halaman ini).");
  }

  // Map header -> canonical key
  const colMap = new Map<number, string>();
  ws.getRow(headerRowNumber).eachCell((cell, col) => {
    const key = HEADER_MAP[norm(cellText(cell.value))];
    if (key) colMap.set(col, key);
  });

  const missing = IMPORT_COLUMNS.filter((c) => c.required && !Array.from(colMap.values()).includes(c.key));
  if (missing.length) {
    fail("/import", `Kolom wajib tidak ditemukan: ${missing.map((m) => m.header).join(", ")}`);
  }

  const { data: coaRows } = await supabase
    .from("coa")
    .select("code,name,is_posting,is_active")
    .eq("is_posting", true)
    .eq("is_active", true);
  const coaSet = new Set((coaRows ?? []).map((c: { code: string }) => c.code));

  const { data: eventRows } = await supabase
    .from("event_codes")
    .select("code,status")
    .eq("region_id", book.region_id)
    .neq("status", "VOID");
  const eventSet = new Set((eventRows ?? []).map((e: { code: string }) => e.code));

  const { data: lockedPeriods } = await supabase
    .from("periods")
    .select("period_year,period_month")
    .eq("status", "LOCKED")
    .or(`region_id.eq.${book.region_id},region_id.is.null`);
  const lockedSet = new Set(
    (lockedPeriods ?? []).map((p: { period_year: number; period_month: number }) => `${p.period_year}-${p.period_month}`),
  );

  // Parse rows
  const parsed: { rowNo: number; payload: Record<string, string>; date: string | null; amount: number }[] = [];
  ws.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowNumber) return;
    const payload: Record<string, string> = {};
    colMap.forEach((key, col) => {
      payload[key] = cellText(row.getCell(col).value);
    });
    if (!Object.values(payload).some((v) => v !== "")) return;
    const date = parseDateCell(row.getCell(Array.from(colMap.entries()).find(([, k]) => k === "tanggal")?.[0] ?? 1).value);
    const amount = Math.max(
      parseMoney(payload.debit ?? "") ?? 0,
      parseMoney(payload.kredit ?? "") ?? 0,
    );
    parsed.push({ rowNo: rowNumber, payload, date, amount });
  });

  if (!parsed.length) fail("/import", "Tidak ada baris data pada file.");
  if (parsed.length > 5000) fail("/import", "Maksimal 5000 baris per batch.");

  // Duplicate detection against existing entries in the same book/date range
  const dates = parsed.map((p) => p.date).filter((d): d is string => Boolean(d)).sort();
  let duplicateSet = new Map<string, string>();
  if (dates.length) {
    const { data: existing } = await supabase
      .from("cash_entries")
      .select("id,entry_date,no_bukti,description,debit,credit")
      .eq("cash_book_id", bookId)
      .neq("status", "VOID")
      .gte("entry_date", dates[0])
      .lte("entry_date", dates[dates.length - 1]);
    duplicateSet = new Map(
      (existing ?? []).map((e: Record<string, unknown>) => [
        `${e.entry_date}|${e.no_bukti ?? ""}|${Number(e.debit)}|${Number(e.credit)}|${e.description}`,
        String(e.id),
      ]),
    );
  }

  const monthCounts = new Map<string, number>();
  for (const row of parsed) {
    if (!row.date) continue;
    const key = row.date.slice(0, 7);
    monthCounts.set(key, (monthCounts.get(key) ?? 0) + 1);
  }
  const dominantMonth = Array.from(monthCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];

  const validated = parsed.map(({ rowNo, payload, date, amount }) => {
    const errors: RowError[] = [];
    const debit = parseMoney(payload.debit ?? "") ?? 0;
    const credit = parseMoney(payload.kredit ?? "") ?? 0;
    const coa = (payload.coa ?? "").trim();
    const ppnFlag = (payload.ppn_flag ?? "").trim().toUpperCase();
    const ppnAmount = parseMoney(payload.ppn_amount ?? "") ?? 0;
    const ppnReason = (payload.ppn_reason ?? "").trim();
    const pphJenis = (payload.pph_jenis ?? "").trim().toUpperCase() || "TIDAK_ADA";

    if (!date) errors.push({ field: "tanggal", message: "Tanggal tidak valid (gunakan YYYY-MM-DD atau DD/MM/YYYY)." });
    if (!(payload.uraian ?? "").trim()) errors.push({ field: "uraian", message: "Uraian wajib diisi." });
    if (!coa) errors.push({ field: "coa", message: "COA wajib diisi." });
    else if (!coaSet.has(coa)) errors.push({ field: "coa", message: `COA ${coa} tidak ada / tidak aktif / bukan akun posting (KAS-04).` });
    if ((debit > 0 && credit > 0) || (debit <= 0 && credit <= 0)) {
      errors.push({ field: "debit", message: "Isi salah satu debit atau kredit." });
    }
    if (date && debit > 0) {
      const key = `${date.slice(0, 7).replace("-", "-")}`;
      if (lockedSet.has(`${date.slice(0, 4)}-${Number(date.slice(5, 7))}`)) {
        errors.push({ field: "tanggal", message: `Periode ${key} terkunci (AKN-02).` });
      }
    }
    if (payload.kode_event) {
      if (!eventSet.has(payload.kode_event.trim())) {
        errors.push({ field: "kode_event", message: "Kode event tidak valid untuk daerah ini (EVT-01/02)." });
      }
    }
    if (ppnFlag && !["PPN", "NON_PPN"].includes(ppnFlag)) {
      errors.push({ field: "ppn_flag", message: "ppn_flag harus PPN atau NON_PPN." });
    }
    if (coa.startsWith("4-") && !ppnFlag) {
      errors.push({ field: "ppn_flag", message: "Akun penjualan wajib punya flag PPN (PJK-02)." });
    }
    if (ppnFlag === "PPN") {
      if (ppnAmount <= 0) errors.push({ field: "ppn_amount", message: "Nilai PPN wajib diisi (PJK-04)." });
      else if (ppnAmount >= Math.max(debit, credit)) {
        errors.push({ field: "ppn_amount", message: "Nilai PPN melebihi total transaksi." });
      }
    }
    if (ppnFlag === "NON_PPN" && !ppnReason) {
      errors.push({ field: "ppn_reason", message: "Alasan NON_PPN wajib diisi (PJK-02)." });
    }
    if (pphJenis !== "TIDAK_ADA") {
      if (!payload.pph_arah) errors.push({ field: "pph_arah", message: "Arah PPh wajib diisi (PJK-05)." });
      if (!(parseMoney(payload.pph_dpp ?? "") ?? 0)) errors.push({ field: "pph_dpp", message: "DPP PPh wajib diisi." });
      if (!(parseMoney(payload.pph_amount ?? "") ?? 0)) errors.push({ field: "pph_amount", message: "Nilai PPh wajib diisi." });
      if (!(payload.pph_bukti_no ?? "").trim() || !(payload.pph_masa ?? "").trim()) {
        errors.push({ field: "pph_bukti_no", message: "Nomor bukti potong dan masa pajak wajib diisi (PJK-05)." });
      }
    }
    if (payload.npwp_lawan && !/^\d{16}$/.test(payload.npwp_lawan.replace(/\D/g, ""))) {
      errors.push({ field: "npwp_lawan", message: "NPWP/NIK harus 16 digit (PJK-08)." });
    }

    let duplicateOf: string | null = null;
    if (date) {
      const dupKey = `${date}|${(payload.no_bukti ?? "").trim()}|${debit}|${credit}|${(payload.uraian ?? "").trim()}`;
      duplicateOf = duplicateSet.get(dupKey) ?? null;
      if (duplicateOf) {
        errors.push({ field: "no_bukti", message: "Duplikat: transaksi dengan tanggal, bukti, jumlah, dan uraian sama sudah ada." });
      }
    }

    if (dominantMonth && date && !date.startsWith(dominantMonth)) {
      errors.push({
        field: "tanggal",
        message: `Peringatan: bulan baris (${date.slice(5, 7)}/${date.slice(0, 4)}) berbeda dari mayoritas batch (${dominantMonth}).`,
      });
    }

    void amount;
    return { rowNo, payload, errors, isValid: !errors.some((e) => !e.message.startsWith("Peringatan:")), duplicateOf };
  });

  const errorCount = validated.filter((v) => !v.isValid).length;

  const { data: batch, error: batchError } = await supabase
    .from("imports")
    .insert({
      region_id: book.region_id,
      cash_book_id: bookId,
      file_name: file.name,
      template_version: TEMPLATE_VERSION,
      status: errorCount === 0 ? "VALIDATED" : "UPLOADED",
      row_count: validated.length,
      valid_count: validated.length - errorCount,
      error_count: errorCount,
      created_by: profile.id,
    })
    .select("id")
    .single();

  if (batchError || !batch) fail("/import", dbMessage(batchError?.message ?? "Gagal menyimpan batch."));

  const { error: rowsError } = await supabase.from("import_rows").insert(
    validated.map((v) => ({
      import_id: batch.id,
      region_id: book.region_id,
      row_no: v.rowNo,
      payload: v.payload,
      errors: v.errors,
      is_valid: v.isValid,
      duplicate_of: v.duplicateOf,
    })),
  );

  if (rowsError) fail("/import", dbMessage(rowsError.message));

  revalidatePath("/import");
  succeed(`/import?id=${batch.id}`, `File dibaca: ${validated.length} baris, ${errorCount} bermasalah (IMP-01/04).`);
}

export async function commitImport(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const id = str(formData.get("import_id"));
  const allowPartial = str(formData.get("allow_partial")) === "1";

  const { data: batch } = await supabase
    .from("imports")
    .select("*, cash_books(coa_code)")
    .eq("id", id)
    .maybeSingle();
  if (!batch) fail("/import", "Batch tidak ditemukan.");
  assertRegionAccess(profile, batch.region_id);
  if (batch.status === "COMMITTED") fail(`/import?id=${id}`, "Batch sudah di-commit.");
  if (batch.status === "ROLLED_BACK") fail(`/import?id=${id}`, "Batch sudah di-rollback.");
  if (batch.error_count > 0 && !allowPartial) {
    fail(`/import?id=${id}`, "Batch masih memiliki error. Perbaiki file atau centang commit baris valid (IMP-04).");
  }

  const { data: rows } = await supabase
    .from("import_rows")
    .select("*")
    .eq("import_id", id)
    .eq("is_valid", true)
    .order("row_no");

  if (!rows?.length) fail(`/import?id=${id}`, "Tidak ada baris valid untuk di-commit.");

  let success = 0;
  let failed = 0;

  for (const row of rows) {
    const p = row.payload as Record<string, string>;
    const debit = parseMoney(p.debit ?? "") ?? 0;
    const credit = parseMoney(p.kredit ?? "") ?? 0;
    const ppnFlag = (p.ppn_flag ?? "").trim().toUpperCase();
    const pphJenis = (p.pph_jenis ?? "").trim().toUpperCase() || "TIDAK_ADA";

    const { data: inserted, error: insertError } = await supabase
      .from("cash_entries")
      .insert({
        region_id: batch.region_id,
        cash_book_id: batch.cash_book_id,
        entry_date: parseDateCell(p.tanggal),
        no_bukti: p.no_bukti || null,
        event_code: p.kode_event || null,
        description: p.uraian,
        debit,
        credit,
        coa_code: p.coa,
        ppn_flag: ppnFlag ? ppnFlag : null,
        ppn_reason: ppnFlag === "NON_PPN" ? p.ppn_reason || null : null,
        ppn_amount: ppnFlag === "PPN" ? parseMoney(p.ppn_amount ?? "") : null,
        pph_jenis: pphJenis,
        pph_arah: pphJenis === "TIDAK_ADA" ? null : p.pph_arah || null,
        pph_dpp: pphJenis === "TIDAK_ADA" ? null : parseMoney(p.pph_dpp ?? ""),
        pph_tarif: pphJenis === "TIDAK_ADA" ? null : parseMoney(p.pph_tarif ?? ""),
        pph_amount: pphJenis === "TIDAK_ADA" ? null : parseMoney(p.pph_amount ?? ""),
        pph_bukti_no: pphJenis === "TIDAK_ADA" ? null : p.pph_bukti_no || null,
        pph_masa: pphJenis === "TIDAK_ADA" ? null : p.pph_masa || null,
        status: "DRAFT",
        import_id: id,
        created_by: profile.id,
        updated_by: profile.id,
      })
      .select("id")
      .single();

    if (insertError || !inserted) {
      failed += 1;
      await supabase
        .from("import_rows")
        .update({ errors: [...(row.errors ?? []), { field: "commit", message: dbMessage(insertError?.message ?? "gagal") }] })
        .eq("id", row.id);
      continue;
    }

    const { error: postError } = await supabase.rpc("post_cash_entry", { p_entry_id: inserted.id });
    if (postError) {
      failed += 1;
      await supabase
        .from("import_rows")
        .update({ errors: [...(row.errors ?? []), { field: "posting", message: dbMessage(postError.message) }] })
        .eq("id", row.id);
      continue;
    }

    await supabase.from("import_rows").update({ cash_entry_id: inserted.id }).eq("id", row.id);
    success += 1;
  }

  await supabase
    .from("imports")
    .update({
      status: "COMMITTED",
      committed_at: new Date().toISOString(),
      committed_by: profile.id,
      note: failed ? `${success} baris berhasil, ${failed} gagal.` : `${success} baris berhasil.`,
      error_count: batch.error_count + failed,
    })
    .eq("id", id);

  await logAudit({
    action: "IMPORT_COMMITTED",
    tableName: "imports",
    recordId: id,
    regionId: batch.region_id,
    actorId: profile.id,
    actorEmail: profile.email,
    note: `${success} ok / ${failed} gagal`,
  });

  revalidatePath("/import");
  revalidatePath("/cash-book");
  succeed(`/import?id=${id}`, `Commit selesai: ${success} baris dijurnal, ${failed} gagal.`);
}

export async function rollbackImport(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  const id = str(formData.get("import_id"));

  const { data: batch } = await supabase.from("imports").select("*").eq("id", id).maybeSingle();
  if (!batch) fail("/import", "Batch tidak ditemukan.");
  assertRegionAccess(profile, batch.region_id);
  if (batch.status !== "COMMITTED") fail(`/import?id=${id}`, "Hanya batch COMMITTED yang bisa di-rollback (IMP-05).");

  const { data: rows } = await supabase
    .from("import_rows")
    .select("cash_entry_id")
    .eq("import_id", id)
    .not("cash_entry_id", "is", null);

  let rolled = 0;
  const failures: string[] = [];

  for (const row of rows ?? []) {
    const { error } = await supabase.rpc("void_cash_entry", {
      p_entry_id: row.cash_entry_id,
      p_reason: `Rollback import ${batch.file_name}`,
    });
    if (error) failures.push(dbMessage(error.message));
    else rolled += 1;
  }

  if (failures.length && rolled === 0) {
    fail(`/import?id=${id}`, `Rollback gagal: ${failures[0]}`);
  }

  await supabase
    .from("imports")
    .update({
      status: "ROLLED_BACK",
      rolled_back_at: new Date().toISOString(),
      rolled_back_by: profile.id,
      note: failures.length ? `${rolled} di-void, ${failures.length} gagal: ${failures[0]}` : `${rolled} transaksi di-void.`,
    })
    .eq("id", id);

  await logAudit({
    action: "IMPORT_ROLLED_BACK",
    tableName: "imports",
    recordId: id,
    regionId: batch.region_id,
    actorId: profile.id,
    actorEmail: profile.email,
    note: `${rolled} entry`,
  });

  revalidatePath("/import");
  revalidatePath("/cash-book");
  succeed(`/import?id=${id}`, `Rollback: ${rolled} transaksi di-void${failures.length ? `, ${failures.length} gagal` : ""}.`);
}
