import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '@/lib/supabaseClient';
import { brandingUrl } from '@/hooks/use-branding';
import { hexToRgb, isHex } from '@/lib/brand';
import { imageToDataUrl, ordinal } from '@/lib/pdf-assets';
import { getClassTeacherRemark, getPrincipalRemark } from '@/lib/remarks';
import { fmt } from '@/lib/results';

type Img = { dataUrl: string; width: number; height: number } | null;
export type Band = { min_score: number; letter: string; remark: string };
export type SchoolInfo = { name: string; short_name: string; motto: string | null; address: string | null; phone: string | null; email: string | null; website: string | null; principal_name: string | null; color: string; logo: Img; signature: Img };
export type SharedAssets = { school: SchoolInfo; bands: Band[] };

export type ReportCardData = {
  school: SchoolInfo; bands: Band[];
  term: { name: string; session: string };
  student: { name: string; admission: string; gender: string | null; dob: string | null; className: string; classTeacher: string | null; levelCode: string };
  components: { id: string; name: string; max: number }[];
  subjects: { name: string; scores: Record<string, number | null>; exempt: boolean; total: number | null; grade: string; remark: string }[];
  position: { position: number | null; class_size: number; average: number | null; total: number | null; subjects: number } | null;
  remarks: { classTeacher: string; principal: string };
};

const DEFAULT_COLOR = '#1e3a8a';

/** School identity + grade bands: loaded once, reused for every card in a bulk run. */
export async function loadSharedAssets(): Promise<SharedAssets> {
  const [{ data: s, error }, { data: b }] = await Promise.all([
    supabase.from('school_settings').select('*').single(),
    supabase.from('grading_bands').select('min_score, letter, remark'),
  ]);
  if (error || !s) throw new Error('Could not load the school settings.');
  const [logo, signature] = await Promise.all([imageToDataUrl(brandingUrl(s.logo_path)), imageToDataUrl(brandingUrl(s.principal_signature_path), 300)]);
  return {
    school: { name: s.school_name, short_name: s.short_name, motto: s.motto, address: s.address, phone: s.phone, email: s.email, website: s.website,
      principal_name: s.principal_name, color: isHex(s.primary_color) ? s.primary_color : DEFAULT_COLOR, logo, signature },
    bands: ((b ?? []) as any[]).map((x) => ({ ...x, min_score: Number(x.min_score) })).sort((x, y) => y.min_score - x.min_score),
  };
}

const bandFor = (total: number, bands: Band[]) => bands.find((b) => b.min_score <= total) ?? null;

export async function loadReportCardData(studentId: string, termId: string, shared?: SharedAssets): Promise<ReportCardData> {
  const assets = shared ?? (await loadSharedAssets());
  const [termQ, studentQ, entriesQ, posQ, remarkQ] = await Promise.all([
    supabase.from('terms').select('name, academic_sessions(name)').eq('id', termId).single(),
    supabase.from('students').select('admission_number, gender, date_of_birth, class_id, profiles(full_name), classes(name, level_id, levels(code), class_teacher:teachers(profiles(full_name)))').eq('id', studentId).single(),
    supabase.from('score_entries')
      .select('score, is_exempt, component_id, assessment_components(name, max_score, sort_order), result_sheets!inner(term_id, status, class_subjects(subjects(name), classes(name, levels(code), class_teacher:teachers(profiles(full_name)))))')
      .eq('student_id', studentId).eq('result_sheets.term_id', termId).eq('result_sheets.status', 'published'),
    supabase.rpc('get_class_position', { p_student: studentId, p_term: termId }),
    supabase.from('report_remarks').select('class_teacher_remark, principal_remark').eq('student_id', studentId).eq('term_id', termId).maybeSingle(),
  ]);
  if (termQ.error || !termQ.data) throw new Error('Term not found.');
  if (studentQ.error || !studentQ.data) throw new Error('Student not found.');
  if (entriesQ.error) throw new Error(entriesQ.error.message);
  const st: any = studentQ.data; const term: any = termQ.data;

  const comps = new Map<string, { id: string; name: string; max: number; order: number }>();
  const subj = new Map<string, { scores: Record<string, number | null>; exempt: boolean }>();
  ((entriesQ.data ?? []) as any[]).forEach((r) => {
    const c = r.assessment_components; if (!c) return;
    comps.set(r.component_id, { id: r.component_id, name: c.name, max: Number(c.max_score), order: c.sort_order });
    const name = r.result_sheets?.class_subjects?.subjects?.name ?? 'Subject';
    const s = subj.get(name) ?? { scores: {}, exempt: false };
    s.scores[r.component_id] = r.score === null ? null : Number(r.score); s.exempt = s.exempt || r.is_exempt; subj.set(name, s);
  });
  const components = [...comps.values()].sort((a, b) => a.order - b.order).map(({ id, name, max }) => ({ id, name, max }));
  const subjects = [...subj.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, s]) => {
    const complete = !s.exempt && components.every((c) => s.scores[c.id] !== null && s.scores[c.id] !== undefined);
    const total = complete ? components.reduce((a, c) => a + (s.scores[c.id] ?? 0), 0) : null;
    const band = total === null ? null : bandFor(total, assets.bands);
    return { name, scores: s.scores, exempt: s.exempt, total, grade: band?.letter ?? '', remark: band?.remark ?? '' };
  });

  const position = posQ.error ? null : (posQ.data as ReportCardData['position']);
  const avg = position?.average ?? (subjects.filter((s) => s.total !== null).length ? subjects.reduce((a, s) => a + (s.total ?? 0), 0) / subjects.filter((s) => s.total !== null).length : null);
  const rm: any = remarkQ.data;
  // after promotion the student's current class differs from the class these results were recorded in
  const histClass: any = ((entriesQ.data ?? []) as any[]).map((r) => r.result_sheets?.class_subjects?.classes).find(Boolean);
  return {
    school: assets.school, bands: assets.bands,
    term: { name: term.name, session: term.academic_sessions?.name ?? '' },
    student: { name: st.profiles?.full_name ?? '', admission: st.admission_number, gender: st.gender, dob: st.date_of_birth, className: histClass?.name ?? st.classes?.name ?? '',
      classTeacher: histClass?.class_teacher?.profiles?.full_name ?? st.classes?.class_teacher?.profiles?.full_name ?? null, levelCode: histClass?.levels?.code ?? st.classes?.levels?.code ?? '' },
    components, subjects, position,
    remarks: {
      classTeacher: rm?.class_teacher_remark || (avg !== null ? getClassTeacherRemark(avg) : ''),
      principal: rm?.principal_remark || (avg !== null ? getPrincipalRemark(avg) : ''),
    },
  };
}

function addLogo(doc: jsPDF, img: Img, x: number, y: number, box: number) {
  if (!img) return;
  const ratio = img.width / img.height;
  const w = ratio >= 1 ? box : box * ratio; const h = ratio >= 1 ? box / ratio : box;
  doc.addImage(img.dataUrl, 'PNG', x + (box - w) / 2, y + (box - h) / 2, w, h);
}

export function buildReportCardDoc(d: ReportCardData): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 12; const [cr, cg, cb] = hexToRgb(d.school.color);
  const color: [number, number, number] = [cr, cg, cb];
  const sch = d.school;

  // ---- header (name shrinks to fit; everything below shifts down if the name needs two lines) ----
  addLogo(doc, sch.logo, M, 10, 24);
  const textW = W - 2 * M - (sch.logo ? 56 : 0); const cx = sch.logo ? W / 2 + 2 : W / 2;
  doc.setFont('helvetica', 'bold');
  let size = 17; let nameLines: string[] = [];
  for (; size >= 10; size -= 1) { doc.setFontSize(size); nameLines = doc.splitTextToSize(sch.name.toUpperCase(), textW); if (nameLines.length <= 2) break; }
  nameLines = nameLines.slice(0, 2);
  doc.setTextColor(...color); doc.setFontSize(size);
  let hy = 16;
  nameLines.forEach((ln) => { doc.text(ln, cx, hy, { align: 'center' }); hy += size * 0.42; });
  hy += 1.5;
  doc.setTextColor(70); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  if (sch.address) { doc.text(sch.address, cx, hy, { align: 'center', maxWidth: textW }); hy += 4.5; }
  const contact = [sch.phone, sch.email, sch.website].filter(Boolean).join('  |  ');
  if (contact) { doc.text(contact, cx, hy, { align: 'center', maxWidth: textW }); hy += 5; }
  if (sch.motto) { doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.text(`"${sch.motto}"`, cx, hy, { align: 'center', maxWidth: textW }); hy += 4.5; }
  const top = Math.max(38, hy + 1);
  doc.setDrawColor(...color); doc.setLineWidth(0.8); doc.line(M, top, W - M, top);

  // ---- title ----
  doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5);
  doc.text('STUDENT REPORT CARD', W / 2, top + 7, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  doc.text(`${d.term.name}  -  ${d.term.session} Session`, W / 2, top + 12.5, { align: 'center' });

  // ---- student details ----
  const p = d.position; const dob = d.student.dob ? new Date(d.student.dob + 'T00:00:00').toLocaleDateString('en-GB') : '-';
  autoTable(doc, {
    startY: top + 16, theme: 'grid', margin: { left: M, right: M },
    styles: { fontSize: 9, cellPadding: 1.8, lineColor: [200, 200, 200] },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: [245, 247, 250], cellWidth: 30 }, 1: { cellWidth: 66 }, 2: { fontStyle: 'bold', fillColor: [245, 247, 250], cellWidth: 32 }, 3: { cellWidth: 'auto' } },
    body: [
      ['Name', d.student.name, 'Admission No.', d.student.admission],
      ['Class', d.student.className, 'Gender', d.student.gender ? d.student.gender[0].toUpperCase() + d.student.gender.slice(1) : '-'],
      ['Date of birth', dob, 'Class teacher', d.student.classTeacher ?? '-'],
      ['Position in class', p?.position ? `${ordinal(p.position)} of ${p.class_size}` : '-', 'Average score', p?.average != null ? fmt(Number(p.average)) : '-'],
    ],
  });

  // ---- results ----
  const compHead = d.components.map((c) => `${c.name}\n(${fmt(c.max)})`);
  const body = d.subjects.map((s) => [s.name, ...d.components.map((c) => (s.exempt ? 'ABS' : s.scores[c.id] === null || s.scores[c.id] === undefined ? '-' : fmt(s.scores[c.id]!))),
    s.total === null ? '-' : fmt(s.total), s.grade || '-', s.remark]);
  const colCount = 1 + d.components.length + 3;
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 5, theme: 'grid', margin: { left: M, right: M },
    head: [['Subject', ...compHead, 'Total\n(100)', 'Grade', 'Remark']],
    body: body.length ? body : [[{ content: 'No published results for this term yet.', colSpan: colCount, styles: { halign: 'center', textColor: 120 } } as any]],
    styles: { fontSize: 8.5, cellPadding: 1.8, lineColor: [200, 200, 200], valign: 'middle' },
    headStyles: { fillColor: color, textColor: 255, halign: 'center', fontSize: 8 },
    columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold', halign: 'left' }, [colCount - 1]: { halign: 'left', cellWidth: 26 }, [colCount - 2]: { halign: 'center', fontStyle: 'bold' }, [colCount - 3]: { halign: 'center', fontStyle: 'bold' } },
    didParseCell: (h) => { if (h.section === 'body' && h.column.index > 0 && h.column.index < colCount - 1 && h.column.index !== colCount - 1) h.cell.styles.halign = 'center'; },
  });

  // ---- summary ----
  let y = (doc as any).lastAutoTable.finalY + 4;
  if (p && p.subjects > 0) {
    doc.setFontSize(9); doc.setTextColor(0); doc.setFont('helvetica', 'bold');
    doc.text(`Subjects graded: ${p.subjects}     Total score: ${fmt(Number(p.total ?? 0))}     Average: ${p.average != null ? fmt(Number(p.average)) : '-'}`, M, y);
    y += 5;
  }

  // ---- remarks ----
  const isHead = ['nursery', 'primary'].includes(d.student.levelCode);
  const needed = 62; if (y + needed > 285) { doc.addPage(); y = 15; }
  const box = (title: string, text: string, yy: number) => {
    doc.setDrawColor(200); doc.setLineWidth(0.3); doc.rect(M, yy, W - 2 * M, 17);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...color); doc.text(title, M + 2, yy + 4.5);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(30); doc.setFontSize(9);
    doc.text(doc.splitTextToSize(text || '-', W - 2 * M - 4).slice(0, 3), M + 2, yy + 9);
  };
  box("CLASS TEACHER'S REMARK", d.remarks.classTeacher, y);
  box(isHead ? "HEAD TEACHER'S REMARK" : "PRINCIPAL'S REMARK", d.remarks.principal, y + 20);
  y += 44;

  // ---- signatures ----
  doc.setTextColor(0); doc.setFontSize(8.5);
  if (sch.signature) { const r = sch.signature.width / sch.signature.height; const h = 11; doc.addImage(sch.signature.dataUrl, 'PNG', W - M - 52 + (50 - Math.min(50, h * r)) / 2, y - 2, Math.min(50, h * r), h); }
  doc.setDrawColor(120); doc.line(M, y + 11, M + 55, y + 11); doc.line(W - M - 55, y + 11, W - M, y + 11);
  doc.setFont('helvetica', 'normal');
  doc.text(d.student.classTeacher ?? 'Class teacher', M, y + 15.5);
  doc.text(sch.principal_name || (isHead ? 'Head teacher' : 'Principal'), W - M - 55, y + 15.5);
  doc.setFont('helvetica', 'italic'); doc.setTextColor(110);
  doc.text('Class teacher', M, y + 19.5); doc.text(isHead ? 'Head teacher' : 'Principal', W - M - 55, y + 19.5);

  // ---- grading key + footer ----
  y += 25;
  const key = d.bands.map((b, i) => { const hi = i === 0 ? 100 : d.bands[i - 1].min_score - 0.01; return `${b.letter} ${fmt(b.min_score)}-${fmt(Math.round(hi * 100) / 100)} ${b.remark}`; }).join('   |   ');
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.2); doc.setTextColor(90);
  doc.text(doc.splitTextToSize('GRADING KEY:  ' + key, W - 2 * M), M, Math.min(y, 282));
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(130);
    doc.text(`Generated ${new Date().toLocaleDateString('en-GB')}  -  ${sch.name}`, M, 292); doc.text(`Page ${i} of ${pages}`, W - M, 292, { align: 'right' });
  }
  return doc;
}

export const reportCardFileName = (d: ReportCardData) => `Report Card - ${d.student.name} - ${d.term.name} ${d.term.session}`.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ') + '.pdf';

export async function downloadReportCard(studentId: string, termId: string) {
  const data = await loadReportCardData(studentId, termId);
  buildReportCardDoc(data).save(reportCardFileName(data));
  return data;
}
