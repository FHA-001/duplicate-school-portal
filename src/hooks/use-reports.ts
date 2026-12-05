import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';
import { fetchAll } from '@/lib/fetch-all';

export type StudentFee = { id: string; name: string; admission: string; class_id: string; class_name: string; expected: number; paid: number; balance: number };
export type ClassFee = { class_id: string; class_name: string; students: number; expected: number; paid: number; balance: number };

/** Fee position of every active student for one term (read-only; computed from fee items and confirmed payments). */
export const useTermFeeStatus = (termId: string) => useQuery({
  queryKey: ['term_fee_status', termId], enabled: !!termId,
  queryFn: async () => {
    const [students, items, payments, classes] = await Promise.all([
      fetchAll<any>((f, t) => supabase.from('students').select('id, admission_number, class_id, profiles(full_name)').eq('lifecycle_status', 'active').not('class_id', 'is', null).order('admission_number').range(f, t)),
      fetchAll<any>((f, t) => supabase.from('fee_items').select('class_id, term_id, amount').eq('is_active', true).range(f, t)),
      fetchAll<any>((f, t) => supabase.from('payments').select('student_id, amount').eq('term_id', termId).order('id').range(f, t)),
      fetchAll<any>((f, t) => supabase.from('classes').select('id, name').order('name').range(f, t)),
    ]);
    const className = new Map(classes.map((c) => [c.id, c.name as string]));
    const expectedByClass = new Map<string, number>();
    items.forEach((i) => { if (!i.term_id || i.term_id === termId) expectedByClass.set(i.class_id, (expectedByClass.get(i.class_id) ?? 0) + Number(i.amount)); });
    const paidBy = new Map<string, number>();
    payments.forEach((p) => paidBy.set(p.student_id, (paidBy.get(p.student_id) ?? 0) + Number(p.amount)));
    const rows: StudentFee[] = students.map((s) => {
      const expected = expectedByClass.get(s.class_id) ?? 0; const paid = paidBy.get(s.id) ?? 0;
      return { id: s.id, name: s.profiles?.full_name ?? '', admission: s.admission_number, class_id: s.class_id, class_name: className.get(s.class_id) ?? '', expected, paid, balance: expected - paid };
    });
    const byClass = new Map<string, ClassFee>();
    rows.forEach((r) => {
      const c = byClass.get(r.class_id) ?? { class_id: r.class_id, class_name: r.class_name, students: 0, expected: 0, paid: 0, balance: 0 };
      c.students++; c.expected += r.expected; c.paid += r.paid; c.balance += r.balance; byClass.set(r.class_id, c);
    });
    return { students: rows, classes: [...byClass.values()].sort((a, b) => a.class_name.localeCompare(b.class_name)) };
  },
});

export type SheetTrack = { class_subject_id: string; class_name: string; subject_name: string; teacher_name: string | null; status: string; sheet_id: string | null };

/** Every active class-subject with the status of its result sheet for a term ('not_started' when none). */
export const useSheetTracker = (termId: string) => useQuery({
  queryKey: ['sheet_tracker', termId], enabled: !!termId,
  queryFn: async () => {
    const [cs, sheets] = await Promise.all([
      fetchAll<any>((f, t) => supabase.from('class_subjects').select('id, classes(name, is_active), subjects(name), teachers(profiles(full_name))').eq('is_active', true).order('created_at').range(f, t)),
      fetchAll<any>((f, t) => supabase.from('result_sheets').select('id, class_subject_id, status').eq('term_id', termId).order('id').range(f, t)),
    ]);
    const bySubject = new Map(sheets.map((s) => [s.class_subject_id, s]));
    return cs.filter((r) => r.classes?.is_active !== false).map((r): SheetTrack => {
      const s = bySubject.get(r.id);
      return { class_subject_id: r.id, class_name: r.classes?.name ?? '', subject_name: r.subjects?.name ?? '', teacher_name: r.teachers?.profiles?.full_name ?? null, status: s?.status ?? 'not_started', sheet_id: s?.id ?? null };
    }).sort((a, b) => a.class_name.localeCompare(b.class_name) || a.subject_name.localeCompare(b.subject_name));
  },
});
