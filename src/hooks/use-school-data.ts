import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/hooks/use-auth';

export type Level = { id: string; code: string; name: string; sort_order: number };
export type ClassRow = { id: string; name: string; level_id: string; class_teacher_id: string | null; is_active: boolean; levels: { name: string } | null; class_teacher: { profiles: { full_name: string } | null } | null };
export type SubjectRow = { id: string; name: string; code: string; is_active: boolean };
export type TeacherOption = { id: string; full_name: string };

const unwrap = <T,>(r: { data: T | null; error: any }): T => { if (r.error) throw new Error(r.error.message); return r.data as T; };

export const useLevels = () => useQuery({
  queryKey: ['levels'],
  queryFn: async () => unwrap(await supabase.from('levels').select('id, code, name, sort_order').order('sort_order')) as Level[],
});

export const useClasses = () => useQuery({
  queryKey: ['classes'],
  queryFn: async () => unwrap(await supabase
    .from('classes')
    .select('id, name, level_id, class_teacher_id, is_active, levels(name), class_teacher:teachers(profiles(full_name))')
    .order('name')) as unknown as ClassRow[],
});

export const useSubjects = () => useQuery({
  queryKey: ['subjects'],
  queryFn: async () => unwrap(await supabase.from('subjects').select('id, name, code, is_active').order('name')) as SubjectRow[],
});

export const useTeacherOptions = () => useQuery({
  queryKey: ['teacher_options'],
  queryFn: async (): Promise<TeacherOption[]> => {
    const rows = unwrap(await supabase.from('teachers').select('id, profiles(full_name, is_active)')) as any[];
    return rows.filter((r) => r.profiles?.is_active !== false).map((r) => ({ id: r.id, full_name: r.profiles?.full_name ?? 'Unnamed' }))
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
  },
});

export type TermRow = { id: string; name: string; term_no: number; is_current: boolean; results_open: boolean; session_id: string; academic_sessions: { name: string } | null };
export const useTerms = () => useQuery({
  queryKey: ['terms_with_session'],
  queryFn: async () => {
    const rows = unwrap(await supabase.from('terms').select('id, name, term_no, is_current, results_open, session_id, academic_sessions(name)')) as unknown as TermRow[];
    return rows.sort((a, b) => (b.academic_sessions?.name ?? '').localeCompare(a.academic_sessions?.name ?? '') || a.term_no - b.term_no);
  },
});
export const termLabel = (t: TermRow) => `${t.academic_sessions?.name ?? ''} - ${t.name}`;

export type Band = { min_score: number; letter: string; remark: string };
export const useGradingBands = () => useQuery({
  queryKey: ['grading_bands'],
  queryFn: async () => (unwrap(await supabase.from('grading_bands').select('min_score, letter, remark')) as any[])
    .map((b) => ({ ...b, min_score: Number(b.min_score) }))
    .sort((a, b) => b.min_score - a.min_score) as Band[],
});

/** Classes the signed-in teacher teaches a subject in, or is class teacher of. */
export const useMyTeachingClasses = () => {
  const { identity } = useAuth();
  return useQuery({
    queryKey: ['my_classes', identity?.profile_id],
    enabled: !!identity?.profile_id,
    queryFn: async () => {
      const me = identity!.profile_id!;
      const [a, b] = await Promise.all([
        supabase.from('class_subjects').select('class_id, classes(id, name, is_active)').eq('teacher_id', me).eq('is_active', true),
        supabase.from('classes').select('id, name, is_active').eq('class_teacher_id', me),
      ]);
      if (a.error) throw new Error(a.error.message);
      if (b.error) throw new Error(b.error.message);
      const map = new Map<string, { id: string; name: string }>();
      (a.data ?? []).forEach((r: any) => r.classes?.is_active && map.set(r.classes.id, { id: r.classes.id, name: r.classes.name }));
      (b.data ?? []).forEach((c: any) => c.is_active && map.set(c.id, { id: c.id, name: c.name }));
      return [...map.values()].sort((x, y) => x.name.localeCompare(y.name));
    },
  });
};
