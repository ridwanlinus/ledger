import { setRegionAction } from "@/lib/actions/region";
import type { Region } from "@/lib/types";

export function RegionSwitcher({
  regions,
  activeId,
}: {
  regions: Region[];
  activeId: string | null;
}) {
  return (
    <form action={setRegionAction} className="flex items-center gap-1.5">
      <label htmlFor="region_id" className="sr-only">
        Daerah
      </label>
      <select
        id="region_id"
        name="region_id"
        defaultValue={activeId ?? ""}
        className="input w-auto min-w-44 py-1 text-xs"
      >
        <option value="">Semua daerah (konsolidasi)</option>
        {regions
          .filter((r) => r.region_code || r.is_placeholder)
          .map((r) => (
            <option key={r.id} value={r.id} disabled={r.is_placeholder}>
              {r.region_code ? `${r.region_code} — ${r.name}` : r.name}
            </option>
          ))}
      </select>
      <button type="submit" className="btn-secondary px-2 py-1 text-xs">
        Terapkan
      </button>
    </form>
  );
}
