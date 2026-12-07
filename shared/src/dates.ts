function parseIso(iso: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) throw new Error(`invalid ISO date: ${iso}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function utcParts(d: Date): [number, number, number] {
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
}

/** Whole years of age on `today` (UTC calendar date). */
export function ageOn(dobIso: string, today: Date): number {
  const [by, bm, bd] = parseIso(dobIso);
  const [ty, tm, td] = utcParts(today);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

/** A document is valid through its expiry day; expired only the day after. */
export function isExpired(expiryIso: string, today: Date): boolean {
  const [ey, em, ed] = parseIso(expiryIso);
  const [ty, tm, td] = utcParts(today);
  return ty * 10000 + tm * 100 + td > ey * 10000 + em * 100 + ed;
}
