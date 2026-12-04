import ExcelJS from "exceljs";
import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getRegionContext } from "@/lib/region";
import { loadCashBookLedger, loadLedger, loadPph, loadPpn, loadTrialBalance } from "@/lib/report-data";
import { natural, postingRows, rollups, summarize, tbNumber } from "@/lib/reports";
import { currentPeriod, monthBounds, monthName } from "@/lib/format";
import { logAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Col = { header: string; key: string; width?: number; num?: boolean };
type Row = Record<string, string | number | null | undefined>;

function addSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  title: string,
  columns: Col[],
  rows: Row[],
) {
  const ws = wb.addWorksheet(sheetName.slice(0, 31));
  const titleRow = ws.addRow([title]);
  titleRow.font = { bold: true, size: 13 };
  ws.addRow([]);
  const header = ws.addRow(columns.map((c) => c.header));
  header.font = { bold: true, color: { argb: "FF0F172A" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
  header.alignment = { vertical: "middle" };

  for (const data of rows) {
    const row = ws.addRow(columns.map((c) => data[c.key] ?? ""));
    columns.forEach((c, i) => {
      if (c.num) row.getCell(i + 1).numFmt = "#,##0.00";
    });
  }

  columns.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.width ?? 18;
  });
  ws.views = [{ state: "frozen", ySplit: 3 }];
  return ws;
}

export async function GET(request: NextRequest) {
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);
  const url = new URL(request.url);
  const type = url.searchParams.get("type") ?? "nl";
  const now = currentPeriod();
  const year = Number(url.searchParams.get("year")) || now.year;
  const month = Number(url.searchParams.get("month")) || now.month;
  const { from, to } = monthBounds(year, month);

  const wb = new ExcelJS.Workbook();
  wb.creator = "PK Ledger";
  wb.created = new Date();

  let label = "Laporan";
  let fileSuffix = `${year}-${String(month).padStart(2, "0")}`;

  if (type === "nl" || type === "bs" || type === "is") {
    const rows = await loadTrialBalance(supabase, region.regionId, year, month);
    label = type === "nl" ? "Neraca Lajur" : type === "bs" ? "Neraca" : "Rugi Laba";

    if (type === "nl") {
      const totals = rollups(rows);
      addSheet(
        wb,
        "Neraca Lajur",
        `${label} — ${region.region?.name ?? "Konsolidasi"} — ${monthName(month)} ${year}`,
        [
          { header: "Kode", key: "code", width: 10 },
          { header: "Nama Akun", key: "name", width: 40 },
          { header: "Klasifikasi", key: "cls", width: 14 },
          { header: "Saldo Awal", key: "opening", width: 18, num: true },
          { header: "Mutasi Debit", key: "md", width: 18, num: true },
          { header: "Mutasi Kredit", key: "mk", width: 18, num: true },
          { header: "Saldo Akhir", key: "ending", width: 18, num: true },
        ],
        rows.map((r) => {
          const t = totals.get(r.coa_code);
          return {
            code: r.coa_code,
            name: r.coa_name,
            cls: r.classification ?? "",
            opening: t?.opening ?? 0,
            md: t?.mut_debit ?? 0,
            mk: t?.mut_credit ?? 0,
            ending: t?.ending ?? 0,
          };
        }),
      );
    } else if (type === "bs") {
      const s = summarize(rows);
      const data: Row[] = [];
      const push = (group: string, prefix: string) => {
        for (const row of postingRows(rows, prefix)) {
          const value = natural(row, tbNumber(row, "ending"));
          if (!value) continue;
          data.push({ group, code: row.coa_code, name: row.coa_name, value });
        }
      };
      push("AKTIVA LANCAR", "1-1");
      push("AKTIVA TETAP", "1-2");
      push("AKTIVA LAIN", "1-3");
      push("HUTANG LANCAR", "2-2");
      push("HUTANG JANGKA PANJANG", "2-3");
      push("MODAL", "3-");
      data.push({ group: "MODAL", code: "", name: "Laba Tahun Berjalan (komputasi)", value: s.currentProfit });
      addSheet(
        wb,
        "Neraca",
        `${label} — ${region.region?.name ?? "Konsolidasi"} — ${monthName(month)} ${year}`,
        [
          { header: "Kelompok", key: "group", width: 26 },
          { header: "Kode", key: "code", width: 10 },
          { header: "Nama", key: "name", width: 42 },
          { header: "Saldo", key: "value", width: 18, num: true },
        ],
        data,
      );
      wb.getWorksheet("Neraca")?.addRow([]);
      wb.getWorksheet("Neraca")?.addRow(["Total Aktiva", "", "", s.totalAssets]);
      wb.getWorksheet("Neraca")?.addRow([
        "Total Hutang + Modal + Laba",
        "",
        "",
        s.totalLiabilities + s.totalEquity + s.currentProfit,
      ]);
      wb.getWorksheet("Neraca")?.addRow(["Selisih", "", "", s.balanceDifference]);
    } else {
      const s = summarize(rows);
      const data: Row[] = [];
      const push = (group: string, prefix: string) => {
        for (const row of postingRows(rows, prefix)) {
          const value = natural(row, tbNumber(row, "ending"));
          if (!value) continue;
          data.push({ group, code: row.coa_code, name: row.coa_name, value });
        }
      };
      push("PENDAPATAN", "4-");
      push("HPP", "5-");
      push("BIAYA ADMINISTRASI", "6-");
      push("PENDAPATAN LAIN", "8-");
      push("BIAYA LAIN", "9-");
      addSheet(
        wb,
        "Rugi Laba",
        `${label} — ${region.region?.name ?? "Konsolidasi"} — ${monthName(month)} ${year}`,
        [
          { header: "Kelompok", key: "group", width: 26 },
          { header: "Kode", key: "code", width: 10 },
          { header: "Nama", key: "name", width: 42 },
          { header: "Jumlah", key: "value", width: 18, num: true },
        ],
        data,
      );
      for (const [name, value] of [
        ["Laba Kotor", s.grossProfit],
        ["Laba Operasi", s.operatingProfit],
        ["Laba Bersih", s.netProfit],
      ] as [string, number][]) {
        wb.getWorksheet("Rugi Laba")?.addRow([]);
        wb.getWorksheet("Rugi Laba")?.addRow([name, "", "", value]);
      }
    }
  }

  if (type === "ledger") {
    const coa = url.searchParams.get("coa") ?? "1-112";
    const rows = (await loadLedger(supabase, region.regionId, year, month, coa)) as Record<string, unknown>[];
    label = `Buku Besar ${coa}`;
    addSheet(
      wb,
      "Buku Besar",
      `${label} — ${monthName(month)} ${year}`,
      [
        { header: "Tanggal", key: "date", width: 13 },
        { header: "No. Jurnal", key: "no", width: 24 },
        { header: "Keterangan", key: "desc", width: 44 },
        { header: "Debit", key: "debit", width: 16, num: true },
        { header: "Kredit", key: "credit", width: 16, num: true },
        { header: "Saldo", key: "balance", width: 18, num: true },
      ],
      rows.map((r) => ({
        date: String(r.journal_date),
        no: String(r.journal_no),
        desc: String(r.description ?? ""),
        debit: Number(r.debit),
        credit: Number(r.credit),
        balance: Number(r.balance),
      })),
    );
    fileSuffix = `${coa}-${fileSuffix}`;
  }

  if (type === "cashbook") {
    const bookId = url.searchParams.get("book") ?? "";
    const { data: book } = await supabase
      .from("cash_books")
      .select("id,region_id,name,coa_code")
      .eq("id", bookId)
      .maybeSingle();
    if (!book || (profile.role === "PIC" && book.region_id !== profile.region_id)) {
      return NextResponse.json({ error: "Buku kas tidak ditemukan" }, { status: 404 });
    }
    const rows = (await loadCashBookLedger(supabase, bookId, from, to)) as Record<string, unknown>[];
    label = `Buku Kas ${book.name}`;
    addSheet(
      wb,
      "Buku Kas",
      `${label} — ${monthName(month)} ${year}`,
      [
        { header: "Tanggal", key: "date", width: 13 },
        { header: "No. Bukti", key: "bukti", width: 16 },
        { header: "Kode Event", key: "event", width: 18 },
        { header: "Uraian", key: "desc", width: 46 },
        { header: "COA", key: "coa", width: 10 },
        { header: "Nama COA", key: "coaName", width: 30 },
        { header: "Debit", key: "debit", width: 16, num: true },
        { header: "Kredit", key: "credit", width: 16, num: true },
        { header: "Saldo", key: "balance", width: 18, num: true },
        { header: "Status", key: "status", width: 10 },
      ],
      rows.map((r) => ({
        date: String(r.entry_date),
        bukti: String(r.no_bukti ?? ""),
        event: String(r.event_code ?? ""),
        desc: String(r.description),
        coa: String(r.coa_code),
        coaName: String(r.coa_name ?? ""),
        debit: Number(r.debit),
        credit: Number(r.credit),
        balance: Number(r.balance),
        status: String(r.status),
      })),
    );
    fileSuffix = `${book.coa_code}-${fileSuffix}`;
  }

  if (type === "journals") {
    let query = supabase
      .from("journals")
      .select("id,journal_no,journal_date,description,source,journal_lines(coa_code,debit,credit,description,coa(name)),regions(region_code)")
      .gte("journal_date", from)
      .lte("journal_date", to)
      .order("journal_date")
      .order("journal_no");
    if (region.regionId) query = query.eq("region_id", region.regionId);
    const { data } = await query;
    label = "Jurnal";
    const rows: Row[] = [];
    for (const j of (data ?? []) as Record<string, unknown>[]) {
      for (const line of (j.journal_lines as Record<string, unknown>[]) ?? []) {
        rows.push({
          date: String(j.journal_date),
          no: String(j.journal_no),
          desc: String(j.description ?? ""),
          coa: String(line.coa_code),
          coaName: String((line.coa as { name?: string } | null)?.name ?? ""),
          debit: Number(line.debit),
          credit: Number(line.credit),
          source: String(j.source),
          region: String((j.regions as { region_code?: string } | null)?.region_code ?? ""),
        });
      }
    }
    addSheet(
      wb,
      "Jurnal",
      `${label} — ${monthName(month)} ${year}`,
      [
        { header: "Tanggal", key: "date", width: 13 },
        { header: "No. Jurnal", key: "no", width: 24 },
        { header: "Keterangan", key: "desc", width: 44 },
        { header: "COA", key: "coa", width: 10 },
        { header: "Nama COA", key: "coaName", width: 30 },
        { header: "Debit", key: "debit", width: 16, num: true },
        { header: "Kredit", key: "credit", width: 16, num: true },
        { header: "Sumber", key: "source", width: 14 },
        { header: "Daerah", key: "region", width: 10 },
      ],
      rows,
    );
  }

  if (type === "ppn") {
    const rows = (await loadPpn(supabase, region.regionId, year)) as Record<string, unknown>[];
    label = "Rekap PPN";
    addSheet(
      wb,
      "PPN",
      `${label} ${year} — ${region.region?.name ?? "Konsolidasi"}`,
      [
        { header: "Masa", key: "masa", width: 14 },
        { header: "Omzet", key: "omzet", width: 18, num: true },
        { header: "PPN Keluaran", key: "out", width: 18, num: true },
        { header: "PPN Masukan", key: "in", width: 18, num: true },
        { header: "DPP Faktur", key: "dpp", width: 18, num: true },
        { header: "PPN Faktur", key: "ppnFaktur", width: 18, num: true },
      ],
      rows.map((r) => ({
        masa: monthName(Number(r.masa)),
        omzet: Number(r.omzet),
        out: Number(r.ppn_keluaran),
        in: Number(r.ppn_masukan),
        dpp: Number(r.dpp_faktur),
        ppnFaktur: Number(r.ppn_faktur),
      })),
    );
    fileSuffix = `${year}`;
  }

  if (type === "pph") {
    const rows = (await loadPph(supabase, region.regionId, year)) as Record<string, unknown>[];
    label = "Rekap PPh";
    addSheet(
      wb,
      "PPh",
      `${label} ${year} — ${region.region?.name ?? "Konsolidasi"}`,
      [
        { header: "Masa", key: "masa", width: 14 },
        { header: "Jenis", key: "jenis", width: 18 },
        { header: "Arah", key: "arah", width: 24 },
        { header: "DPP", key: "dpp", width: 18, num: true },
        { header: "PPh", key: "pph", width: 18, num: true },
        { header: "Jumlah", key: "jumlah", width: 10 },
      ],
      rows.map((r) => ({
        masa: monthName(Number(r.masa)),
        jenis: String(r.pph_jenis),
        arah: String(r.arah),
        dpp: Number(r.dpp),
        pph: Number(r.pph),
        jumlah: Number(r.jumlah),
      })),
    );
    fileSuffix = `${year}`;
  }

  if (type === "po") {
    let query = supabase
      .from("po_progress")
      .select("*, regions(region_code,name)")
      .order("tgl_po", { ascending: false })
      .limit(2000);
    if (region.regionId) query = query.eq("region_id", region.regionId);
    const { data } = await query;
    label = "PO Progress";
    addSheet(
      wb,
      "PO Progress",
      `${label} — ${region.region?.name ?? "Konsolidasi"}`,
      [
        { header: "Daerah", key: "region", width: 10 },
        { header: "No. PO", key: "po", width: 18 },
        { header: "Tgl PO", key: "tglPo", width: 13 },
        { header: "Kode Event", key: "event", width: 18 },
        { header: "Status", key: "status", width: 16 },
        { header: "No. Invoice", key: "invoice", width: 18 },
        { header: "Pembayaran", key: "bayar", width: 12 },
        { header: "Nilai PO", key: "nilai", width: 18, num: true },
        { header: "Tgl Lunas", key: "lunas", width: 13 },
      ],
      ((data ?? []) as Record<string, unknown>[]).map((p) => ({
        region: String((p.regions as { region_code?: string } | null)?.region_code ?? ""),
        po: String(p.no_po),
        tglPo: String(p.tgl_po),
        event: String(p.event_code ?? ""),
        status: String(p.status_pelaksanaan),
        invoice: String(p.no_invoice ?? ""),
        bayar: String(p.status_pembayaran),
        nilai: Number(p.nilai_po ?? 0),
        lunas: String(p.tgl_lunas ?? ""),
      })),
    );
    fileSuffix = "";
  }

  if (type === "coa") {
    const { data } = await supabase.from("coa").select("*").order("code");
    label = "Chart of Account";
    addSheet(
      wb,
      "COA",
      `${label} — ${region.region?.name ?? "Semua"}`,
      [
        { header: "Kode", key: "code", width: 10 },
        { header: "Nama", key: "name", width: 42 },
        { header: "Level", key: "level", width: 10 },
        { header: "Induk", key: "parent", width: 10 },
        { header: "Laporan", key: "report", width: 10 },
        { header: "Saldo Normal", key: "normal", width: 12 },
        { header: "Posting", key: "posting", width: 9 },
        { header: "Kontra", key: "contra", width: 8 },
        { header: "Aktif", key: "active", width: 8 },
        { header: "Tipe Pajak", key: "tax", width: 20 },
        { header: "Perlakuan Fiskal", key: "fiscal", width: 18 },
      ],
      ((data ?? []) as Record<string, unknown>[]).map((c) => ({
        code: String(c.code),
        name: String(c.name),
        level: String(c.level),
        parent: String(c.parent_code ?? ""),
        report: String(c.report),
        normal: String(c.normal_balance),
        posting: c.is_posting ? "ya" : "tidak",
        contra: c.is_contra ? "ya" : "tidak",
        active: c.is_active ? "ya" : "tidak",
        tax: String(c.tax_type ?? ""),
        fiscal: String(c.fiscal_treatment),
      })),
    );
    fileSuffix = "";
  }

  if (!wb.worksheets.length) {
    return NextResponse.json({ error: "Jenis ekspor tidak dikenal" }, { status: 400 });
  }

  await logAudit({
    action: "EXPORT",
    actorId: profile.id,
    actorEmail: profile.email,
    regionId: region.regionId,
    note: `${type} ${fileSuffix}`,
  });

  const buffer = await wb.xlsx.writeBuffer();
  const filename = `PK-${label.replace(/[^a-zA-Z0-9]+/g, "-")}${fileSuffix ? `-${fileSuffix}` : ""}.xlsx`;

  return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
