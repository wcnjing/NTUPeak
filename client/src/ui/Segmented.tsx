/** iOS segmented control (single choice). */
export function Segmented<T extends string>({ options, value, onChange, label }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="iseg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value} type="button" role="radio" aria-checked={o.value === value}
          className={o.value === value ? 'on' : undefined} onClick={() => onChange(o.value)}
        >{o.label}</button>
      ))}
    </div>
  );
}
