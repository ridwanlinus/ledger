import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { getRegionContext } from "@/lib/region";
import { money } from "@/lib/format";
import { Card, EmptyState, PageHeader, Stat } from "@/components/ui";

export const dynamic = "force-dynamic";

type BookRow = {
  id: string;
  region_code: string | null;
  region_name: string;
  coa_code: string;
  name: string;
  opening_balance: number;
  opening_date: string;
  saldo: number;
  is_active: boolean;
};

export default async function CashBookPage() {
  const { supabase, profile } = await requireAuth();
  const region = await getRegionContext(profile);

  const { data, error } = await supabase.rpc("report_cash_books", { p_region: region.regionId });
  const books = (data ?? []) as BookRow[];
  const total = books.reduce((sum, b) => sum + Number(b.saldo), 0);

  return (
    <div>
      <PageHeader
        title="Buku Kas"
        description="Titik input utama PIC. Setiap baris menghasilkan jurnal double-entry otomatis (KAS-03)."
      >
        <Link href="/reports/nl" className="btn-secondary">
          Neraca Lajur
        </Link>
      </PageHeader>

      {error ? (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error.message}
        </div>
      ) : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Total saldo buku kas" value={money(total)} hint={`${books.length} buku kas`} />
        <Stat
          label="Saldo negatif"
          value={String(books.filter((b) => Number(b.saldo) < 0).length)}
          hint="Perlakuan saldo negatif: TBD-8"
          tone="red"
        />
        <Stat
          label="Buku nonaktif"
          value={String(books.filter((b) => !b.is_active).length)}
          hint="Akun dipakai tidak dihapus (INT-01)"
        />
      </div>

      <Card bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                {profile.role === "SYSADMIN" ? <th className="th">Daerah</th> : null}
                <th className="th">Buku Kas</th>
                <th className="th">Akun Kas/Bank</th>
                <th className="th num">Saldo Awal</th>
                <th className="th num">Saldo Berjalan</th>
                <th className="th">Status</th>
                <th className="th" />
              </tr>
            </thead>
            <tbody>
              {books.map((book) => (
                <tr key={book.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50">
                  {profile.role === "SYSADMIN" ? (
                    <td className="td text-slate-500">{book.region_code ?? book.region_name}</td>
                  ) : null}
                  <td className="td font-medium text-slate-900">{book.name}</td>
                  <td className="td">
                    <span className="font-mono text-xs text-slate-500">{book.coa_code}</span>
                  </td>
                  <td className="td num text-slate-500">{money(book.opening_balance)}</td>
                  <td className={`td num font-medium ${Number(book.saldo) < 0 ? "text-rose-700" : ""}`}>
                    {money(book.saldo)}
                  </td>
                  <td className="td">{book.is_active ? "Aktif" : "Nonaktif"}</td>
                  <td className="td text-right">
                    <Link href={`/cash-book/${book.id}`} className="link text-xs">
                      Buka →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!books.length ? <EmptyState>Belum ada buku kas untuk daerah ini.</EmptyState> : null}
        </div>
      </Card>

      <p className="mt-3 text-xs text-slate-400">
        Saldo awal ditetapkan saat onboarding; saldo berjalan dihitung server (KAS-05).
      </p>
    </div>
  );
}
