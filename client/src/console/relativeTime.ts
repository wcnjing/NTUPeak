/** "3 min ago" style label; no date library. */
export function relativeTime(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '—';
  const sec = Math.round((now.getTime() - new Date(iso).getTime()) / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}
