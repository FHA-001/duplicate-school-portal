import { jsPDF } from 'jspdf';
import { hexToRgb } from '@/lib/brand';
import { loadSharedAssets, type SharedAssets } from '@/lib/report-card';

export type Slip = { role: 'Student' | 'Parent'; name: string; detail: string; login: string; password: string };

/** Printable login slips, 8 per A4 page (cut along the dashed lines). Passwords exist only in the browser's memory. */
export function buildLoginSlipsDoc(slips: Slip[], assets: SharedAssets, portal = window.location.origin): jsPDF {
  const sch = assets.school; const color = hexToRgb(sch.color) as [number, number, number];
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const SW = 93, SH = 68, MX = 8.5, MY = 10, GX = 3, GY = 3;
  slips.forEach((s, i) => {
    const pos = i % 8; if (i > 0 && pos === 0) doc.addPage();
    const x = MX + (pos % 2) * (SW + GX); const y = MY + Math.floor(pos / 2) * (SH + GY);
    doc.setDrawColor(150); doc.setLineWidth(0.25); doc.setLineDashPattern([1.5, 1.5], 0); doc.rect(x, y, SW, SH); doc.setLineDashPattern([], 0);
    if (sch.logo) { const r = sch.logo.width / sch.logo.height; const box = 11; const w = r >= 1 ? box : box * r; const h = r >= 1 ? box / r : box; doc.addImage(sch.logo.dataUrl, 'PNG', x + 3 + (box - w) / 2, y + 3 + (box - h) / 2, w, h); }
    const tx = x + (sch.logo ? 16 : 4);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...color);
    doc.text(doc.splitTextToSize(sch.name.toUpperCase(), SW - (tx - x) - 3).slice(0, 2), tx, y + 6.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(100); doc.text(`${s.role.toUpperCase()} PORTAL LOGIN`, tx, y + 13);
    doc.setDrawColor(...color); doc.setLineWidth(0.4); doc.line(x + 3, y + 17, x + SW - 3, y + 17);
    doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.text(doc.splitTextToSize(s.name, SW - 8).slice(0, 2), x + 4, y + 23);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(90); doc.text(s.detail, x + 4, y + (s.name.length > 34 ? 33 : 28.5), { maxWidth: SW - 8 });
    doc.setFontSize(7); doc.setTextColor(110); doc.text('Username', x + 4, y + 38);
    doc.setFont('courier', 'bold'); doc.setFontSize(11); doc.setTextColor(0); doc.text(s.login, x + 4, y + 43, { maxWidth: SW - 8 });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(110); doc.text('Temporary password', x + 4, y + 49);
    doc.setFont('courier', 'bold'); doc.setFontSize(13); doc.setTextColor(0); doc.text(s.password, x + 4, y + 55);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(100);
    doc.text(`Sign in at ${portal} and choose a new password. Keep this slip private.`, x + 4, y + 62, { maxWidth: SW - 8 });
  });
  return doc;
}

export async function downloadLoginSlips(slips: Slip[], fileName = 'Login slips', shared?: SharedAssets) {
  const assets = shared ?? (await loadSharedAssets());
  buildLoginSlipsDoc(slips, assets).save(`${fileName}.pdf`.replace(/[\\/:*?"<>|]+/g, '-'));
}
