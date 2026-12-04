import { MONTHS } from "@/lib/format";

export function PeriodFilter({
  year,
  month,
  extra,
  showMonth = true,
}: {
  year: number;
  month: number;
  extra?: React.ReactNode;
  showMonth?: boolean;
}) {
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 7 }, (_, i) => currentYear + 1 - i);

  return (
    <form className="flex flex-wrap items-end gap-2">
      {showMonth ? (
        <div>
          <label className="label" htmlFor="month">
            Bulan
          </label>
          <select id="month" name="month" defaultValue={month} className="input w-36">
            {MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div>
        <label className="label" htmlFor="year">
          Tahun
        </label>
        <select id="year" name="year" defaultValue={year} className="input w-28">
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>
      {extra}
      <button type="submit" className="btn-secondary">
        Tampilkan
      </button>
    </form>
  );
}
