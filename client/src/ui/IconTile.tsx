import type { ReactNode } from 'react';

export type TileColor = 'blue' | 'orange' | 'green' | 'gray' | 'yellow';

/** Rounded coloured square holding a line icon (iOS Settings style). */
export function IconTile({ color = 'blue', children }: { color?: TileColor; children: ReactNode }) {
  return <span className={`itile itile-${color}`}>{children}</span>;
}
