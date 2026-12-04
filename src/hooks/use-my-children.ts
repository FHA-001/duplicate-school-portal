import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';

export type Child = { id: string; admission_number: string; class_id: string | null; lifecycle_status: string; profiles: { full_name: string } | null; classes: { name: string } | null };

/** The signed-in parent's linked children. The database returns only linked students (RLS). */
export const useMyChildren = () => useQuery({
  queryKey: ['my_children_full'],
  queryFn: async (): Promise<Child[]> => {
    const { data, error } = await supabase.from('students')
      .select('id, admission_number, class_id, lifecycle_status, profiles(full_name), classes(name)').order('admission_number');
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as Child[];
  },
});

export type FeeSummary = { term_id: string; fees_total: number; paid_total: number; balance: number };
export async function fetchFeeSummary(studentId: string, termId?: string): Promise<FeeSummary> {
  const { data, error } = await supabase.rpc('get_student_fee_summary', { p_student: studentId, p_term: termId ?? null });
  if (error) throw new Error(error.message);
  const d = data as any;
  return { term_id: d.term_id, fees_total: Number(d.fees_total), paid_total: Number(d.paid_total), balance: Number(d.balance) };
}
