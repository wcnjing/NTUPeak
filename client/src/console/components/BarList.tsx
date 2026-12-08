export interface BarRow { label: string; value: number; note?: string; display?: string }

/**
 * Plain CSS horizontal bars. Rendered as a real table (visually hidden headers) so screen readers get
 * label / value / note per row. Largest first unless `keepOrder`. Bars scale to the largest value;
 * an all-zero (or non-finite) list renders zero-width bars rather than NaN/Infinity.
 */
export function BarList({ rows, format = String, caption, keepOrder, tone }: {
  rows: BarRow[]; format?: (n: number) => string; caption: string; keepOrder?: boolean; tone?: 'bad' | 'good';
}) {
  const safe = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  const sorted = keepOrder ? rows : [...rows].sort((a, b) => safe(b.value) - safe(a.value));
  const max = Math.max(0, ...sorted.map((r) => safe(r.value)));
  return (
    <table className="barlist">
      <caption className="sr-only">{caption}</caption>
      <thead className="sr-only"><tr><th scope="col">Item</th><th scope="col">Bar</th><th scope="col">Value</th><th scope="col">Note</th></tr></thead>
      <tbody>
        {sorted.map((r) => {
          const pct = max > 0 ? Math.round((safe(r.value) / max) * 100) : 0;
          return (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td className="track"><span className={`fill${tone ? ` ${tone}` : ''}`} style={{ width: `${pct}%` }} /></td>
              <td className="val">{r.display ?? format(r.value)}</td>
              <td className="note">{r.note}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
