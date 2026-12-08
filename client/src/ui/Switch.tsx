/** iOS switch. The label text is rendered beside it and tied in with aria-labelledby. */
export function Switch({ checked, onChange, labelledBy }: { checked: boolean; onChange: (on: boolean) => void; labelledBy: string }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-labelledby={labelledBy}
      className={checked ? 'sw2 on' : 'sw2'} onClick={() => onChange(!checked)}
    />
  );
}
