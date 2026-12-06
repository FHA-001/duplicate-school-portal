import { jsPDF } from 'jspdf';
import { supabase } from '@/lib/supabaseClient';
import { hexToRgb } from '@/lib/brand';
import { nairaInWords } from '@/lib/pdf-assets';
import { loadSharedAssets, type SharedAssets } from '@/lib/report-card';
import { naira } from '@/lib/money';

export async function downloadReceipt(paymentId: string, shared?: SharedAssets) {
  const assets = shared ?? (await loadSharedAssets());
  const { data, error } = await supabase.from('payments')
    .select('receipt_number, received_on, amount, terms(name, academic_sessions(name)), students(admission_number, profiles(full_name), classes(name)), payment_submissions(method, reference, bank_name)')
    .eq('id', paymentId).single();
  if (error || !data) throw new Error('Could not load this receipt.');
  const p: any = data; const sch = assets.school;
  const doc = new jsPDF({ unit: 'mm', format: 'a5' });
  const W = 148, M = 10; const color = hexToRgb(sch.color) as [number, number, number];

  if (sch.logo) { const r = sch.logo.width / sch.logo.height; const box = 20; const w = r >= 1 ? box : box * r; const h = r >= 1 ? box / r : box; doc.addImage(sch.logo.dataUrl, 'PNG', M + (box - w) / 2, 8 + (box - h) / 2, w, h); }
  doc.setTextColor(...color); doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
  doc.text(sch.name.toUpperCase(), W / 2 + 6, 14, { align: 'center', maxWidth: W - 2 * M - 26 });
  doc.setTextColor(80); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
  if (sch.address) doc.text(sch.address, W / 2 + 6, 19.5, { align: 'center', maxWidth: W - 2 * M - 26 });
  const contact = [sch.phone, sch.email].filter(Boolean).join('  |  '); if (contact) doc.text(contact, W / 2 + 6, 23.5, { align: 'center', maxWidth: W - 2 * M - 26 });
  doc.setDrawColor(...color); doc.setLineWidth(0.7); doc.line(M, 31, W - M, 31);

  doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text('OFFICIAL RECEIPT', W / 2, 39, { align: 'center' });
  doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  doc.text(`Receipt No: ${p.receipt_number}`, M, 47); doc.text(`Date: ${new Date(p.received_on + 'T00:00:00').toLocaleDateString('en-GB')}`, W - M, 47, { align: 'right' });

  const sub = p.payment_submissions ?? {};
  const rows: [string, string][] = [
    ['Received for', p.students?.profiles?.full_name ?? '-'],
    ['Admission no.', p.students?.admission_number ?? '-'],
    ['Class', p.students?.classes?.name ?? '-'],
    ['Term', `${p.terms?.name ?? ''} ${p.terms?.academic_sessions?.name ?? ''}`.trim()],
    ['Payment method', sub.method ?? '-'],
    ['Reference', sub.reference || '-'],
  ];
  let y = 54;
  rows.forEach(([k, v]) => { doc.setFont('helvetica', 'bold'); doc.setTextColor(90); doc.text(k, M, y); doc.setFont('helvetica', 'normal'); doc.setTextColor(0); doc.text(String(v), M + 36, y, { maxWidth: W - 2 * M - 36 }); y += 6.5; });

  y += 2; doc.setFillColor(...color); doc.roundedRect(M, y, W - 2 * M, 14, 2, 2, 'F');
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('AMOUNT RECEIVED', M + 4, y + 8.8);
  doc.setFontSize(14); doc.text(naira(p.amount), W - M - 4, y + 9, { align: 'right' });
  y += 20; doc.setTextColor(40); doc.setFont('helvetica', 'italic'); doc.setFontSize(8.5);
  doc.text(doc.splitTextToSize(`Amount in words: ${nairaInWords(Number(p.amount))}`, W - 2 * M), M, y);

  y += 22; doc.setDrawColor(120); doc.setLineWidth(0.3); doc.line(W - M - 50, y, W - M, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(90); doc.text('Authorised signature (Accounts)', W - M - 50, y + 4);
  doc.setFontSize(7); doc.setTextColor(130); doc.text('This receipt is valid only for payments confirmed by the school accounts office.', W / 2, 200, { align: 'center' });
  doc.save(`Receipt ${p.receipt_number}.pdf`.replace(/[\\/:*?"<>|]+/g, '-'));
}
