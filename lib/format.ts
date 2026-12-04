const idr = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const idr0 = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** 1234567.89 -> "1.234.567,89" (TEK-04). */
export function money(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  if (!Number.isFinite(n)) return "0,00";
  return idr.format(n);
}

export function money0(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  if (!Number.isFinite(n)) return "0";
  return idr0.format(n);
}

/** 1234567.89 -> "Rp 1.234.567,89" */
export function rupiah(value: number | string | null | undefined): string {
  return `Rp ${money(value)}`;
}

export function compact(value: number | null | undefined): string {
  const n = Number(value ?? 0);
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(".", ",")} M`;
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(0)} rb`;
  return money0(n);
}

/** Parse "1.234.567,89", "1234567.89", "1,5" into a number. Returns null when unparseable. */
export function parseMoney(raw: FormDataEntryValue | null | undefined): number | null {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  s = s.replace(/rp/gi, "").replace(/\s/g, "").replace(/\u00a0/g, "");
  if (s.startsWith("(") && s.endsWith(")")) s = `-${s.slice(1, -1)}`;
  const hasDot = s.includes(".");
  const hasComma = s.includes(",");
  if (hasDot && hasComma) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (hasComma) {
    s = s.replace(",", ".");
  } else if (hasDot) {
    // 1.234.567 -> thousands, 1234.56 -> decimal
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "-";
  const d = typeof value === "string" ? new Date(`${value.slice(0, 10)}T00:00:00`) : value;
  if (Number.isNaN(d.getTime())) return "-";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "-";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "-";
  const time = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d);
  return `${formatDate(d)} ${time}`;
}

export const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export function monthName(month: number): string {
  return MONTHS[Math.min(11, Math.max(0, month - 1))];
}

export function periodLabel(year: number, month: number): string {
  return `${monthName(month)} ${year}`;
}

export function todayJakarta(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return parts;
}

export function currentPeriod(): { year: number; month: number } {
  const iso = todayJakarta();
  return { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) };
}

export function monthBounds(year: number, month: number): { from: string; to: string } {
  const from = `${year}-${String(month).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(year, month, 0));
  const to = `${year}-${String(month).padStart(2, "0")}-${String(last.getUTCDate()).padStart(2, "0")}`;
  return { from, to };
}

export function yearOptions(span = 5): number[] {
  const { year } = currentPeriod();
  return Array.from({ length: span }, (_, i) => year - i);
}

export function num(value: FormDataEntryValue | null | undefined): number {
  return parseMoney(value) ?? 0;
}

export function str(value: FormDataEntryValue | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}
