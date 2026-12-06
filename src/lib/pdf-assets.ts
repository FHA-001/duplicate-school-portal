/** Loads an image URL and returns a PNG data URL (works for PNG/JPG/WebP) plus its size, for embedding in PDFs. */
export async function imageToDataUrl(url: string | null | undefined, maxPx = 400): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxPx / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale)); const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d'); if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
  } catch { return null; } // a missing logo must never stop a PDF from being produced
}

export const ordinal = (n: number) => { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

export function nairaInWords(amount: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const below1000 = (n: number): string => {
    const parts: string[] = [];
    if (n >= 100) { parts.push(ones[Math.floor(n / 100)] + ' Hundred'); n %= 100; if (n) parts.push('and'); }
    if (n >= 20) { parts.push(tens[Math.floor(n / 10)] + (n % 10 ? '-' + ones[n % 10] : '')); } else if (n > 0) parts.push(ones[n]);
    return parts.join(' ');
  };
  const whole = Math.floor(Math.abs(amount)); const kobo = Math.round((Math.abs(amount) - whole) * 100);
  if (whole === 0 && kobo === 0) return 'Zero Naira Only';
  const scales = [[1_000_000_000, 'Billion'], [1_000_000, 'Million'], [1_000, 'Thousand']] as const;
  let rest = whole; const words: string[] = [];
  for (const [value, name] of scales) { if (rest >= value) { words.push(below1000(Math.floor(rest / value)) + ' ' + name); rest %= value; } }
  if (rest > 0) words.push((words.length && rest < 100 ? 'and ' : '') + below1000(rest));
  let out = words.join(', ').replace(/, and /g, ' and ') + (whole ? ' Naira' : '');
  if (kobo) out += (whole ? ' and ' : '') + below1000(kobo) + ' Kobo';
  return out + ' Only';
}
