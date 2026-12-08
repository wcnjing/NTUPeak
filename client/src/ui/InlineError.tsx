import type { ReactNode } from 'react';
import { IconWarn } from './icons.tsx';

/** Error line with a warning icon, announced to screen readers. */
export function InlineError({ children }: { children: ReactNode }) {
  return <p className="err" role="alert"><IconWarn /><span>{children}</span></p>;
}
