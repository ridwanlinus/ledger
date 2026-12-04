import { requireSysadmin } from "@/lib/auth";
import { createUser, resetUserPassword, setUserActive } from "@/lib/actions/admin";
import { formatDateTime } from "@/lib/format";
import { Badge, Card, EmptyState, Flash, Notice, PageHeader, SectionTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const sp = await searchParams;
  const { supabase } = await requireSysadmin();

  const [{ data: users }, { data: regions }] = await Promise.all([
    supabase.from("users").select("*, regions(region_code,name)").order("role").order("full_name"),
    supabase.from("regions").select("id,region_code,name").order("region_code", { nullsFirst: false }),
  ]);

  const activePics = new Map(
    (users ?? [])
      .filter((u: Record<string, unknown>) => u.role === "PIC" && u.is_active)
      .map((u: Record<string, unknown>) => [String(u.region_id), String(u.email)]),
  );

  return (
    <div>
      <PageHeader
        title="Pengguna"
        description="Hanya Sysadmin yang membuat, mengubah, menonaktifkan, dan mereset password (ROL-01)."
      />

      <Flash error={sp.error} ok={sp.ok} />

      <Notice tone="slate">
        Satu daerah hanya boleh punya satu PIC aktif. Pergantian PIC: nonaktifkan yang lama, buat yang baru; data
        lama tetap atas nama user lama (ROL-02/ROL-04).
      </Notice>

      <Card className="mt-4 mb-4">
        <SectionTitle hint="Password awal wajib diganti saat login pertama">Tambah pengguna</SectionTitle>
        <form action={createUser} className="grid gap-3 md:grid-cols-6">
          <div className="md:col-span-2">
            <label className="label" htmlFor="full_name">
              Nama lengkap
            </label>
            <input id="full_name" name="full_name" required className="input" />
          </div>
          <div className="md:col-span-2">
            <label className="label" htmlFor="email">
              Email
            </label>
            <input id="email" name="email" type="email" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="role">
              Peran
            </label>
            <select id="role" name="role" className="input" defaultValue="PIC">
              <option value="PIC">PIC</option>
              <option value="SYSADMIN">SYSADMIN</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="region_id">
              Daerah (PIC)
            </label>
            <select id="region_id" name="region_id" className="input">
              <option value="">—</option>
              {(regions ?? [])
                .filter((r: Record<string, unknown>) => r.region_code)
                .map((r: Record<string, unknown>) => {
                  const taken = activePics.get(String(r.id));
                  return (
                    <option key={String(r.id)} value={String(r.id)} disabled={Boolean(taken)}>
                      {String(r.region_code)}
                      {taken ? " (sudah ada PIC)" : ""}
                    </option>
                  );
                })}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="label" htmlFor="password">
              Password awal (min. 12)
            </label>
            <input id="password" name="password" required minLength={12} className="input" />
          </div>
          <div className="md:col-span-6">
            <button className="btn-primary">Buat akun</button>
          </div>
        </form>
      </Card>

      <Card bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="th">Nama</th>
                <th className="th">Email</th>
                <th className="th">Peran</th>
                <th className="th">Daerah</th>
                <th className="th">Login terakhir</th>
                <th className="th">Status</th>
                <th className="th">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {(users ?? []).map((u: Record<string, unknown>) => (
                <tr key={String(u.id)} className="border-b border-slate-50 last:border-0">
                  <td className="td font-medium text-slate-900">{String(u.full_name)}</td>
                  <td className="td text-xs">{String(u.email)}</td>
                  <td className="td">
                    <Badge tone={u.role === "SYSADMIN" ? "blue" : "teal"}>{String(u.role)}</Badge>
                  </td>
                  <td className="td text-xs">
                    {(u.regions as { region_code?: string } | null)?.region_code ?? "—"}
                  </td>
                  <td className="td text-xs text-slate-500">
                    {u.last_login_at ? formatDateTime(String(u.last_login_at)) : "belum pernah"}
                  </td>
                  <td className="td">
                    {u.is_active ? <Badge tone="green">Aktif</Badge> : <Badge tone="red">Nonaktif</Badge>}
                    {u.must_change_password ? (
                      <div className="mt-0.5 text-[10px] text-amber-600">wajib ganti password</div>
                    ) : null}
                  </td>
                  <td className="td">
                    <div className="flex flex-col gap-1">
                      <form action={setUserActive}>
                        <input type="hidden" name="user_id" value={String(u.id)} />
                        <input type="hidden" name="active" value={u.is_active ? "0" : "1"} />
                        <button className="link text-xs">{u.is_active ? "Nonaktifkan" : "Aktifkan"}</button>
                      </form>
                      <details>
                        <summary className="cursor-pointer text-xs text-slate-500">Reset password</summary>
                        <form action={resetUserPassword} className="mt-1 w-52 space-y-1 rounded border border-slate-200 bg-white p-2 shadow">
                          <input type="hidden" name="user_id" value={String(u.id)} />
                          <input name="password" required minLength={12} placeholder="Password baru" className="input py-1 text-xs" />
                          <button className="btn-secondary w-full py-1 text-[11px]">Reset</button>
                        </form>
                      </details>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!users?.length ? <EmptyState>Belum ada pengguna.</EmptyState> : null}
        </div>
      </Card>
    </div>
  );
}
