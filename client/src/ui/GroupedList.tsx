import type { ReactNode } from 'react';

/** Inset grouped list. `plain` = rows without icon tiles (separators start at the text edge). */
export function GroupedList({ children, plain, role, label }: {
  children: ReactNode; plain?: boolean; role?: 'radiogroup' | 'list'; label?: string;
}) {
  return <div className={plain ? 'grp grp-plain' : 'grp'} role={role} aria-label={label}>{children}</div>;
}

/** Small text under a grouped list, with an optional leading icon. */
export function Footnote({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return <p className="ft">{icon}<span>{children}</span></p>;
}

/** Uppercase caption above a grouped list. */
export function SectionHeader({ children }: { children: ReactNode }) {
  return <h2 className="hdr">{children}</h2>;
}
