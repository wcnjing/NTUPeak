/** Coarse "<OS> · <Browser>" label. The raw user agent is never stored or audited. */
export function deviceClassFrom(userAgent: string | undefined): string {
  const ua = userAgent ?? '';
  let os = 'Other';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux|X11/i.test(ua)) os = 'Linux';

  let browser = 'Other';
  if (/FBAN|FBAV|Instagram|Line\/|; wv\)/.test(ua)) browser = 'In-app';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Edg(e|A|iOS)?\//.test(ua)) browser = 'Edge';
  else if (/Firefox\/|FxiOS\//.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS\//.test(ua)) browser = 'Chrome';
  else if (/Safari\//.test(ua)) browser = 'Safari';
  return `${os} · ${browser}`;
}
