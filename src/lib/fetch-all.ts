/**
 * Supabase returns at most 1000 rows per request. This loops through pages so lists of any size are complete.
 * Usage: await fetchAll((from, to) => supabase.from('students').select('...').order('admission_number').range(from, to))
 */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: { message: string } | null }>, pageSize = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < pageSize) break;
    if (from > 200000) break; // safety stop
  }
  return out;
}
