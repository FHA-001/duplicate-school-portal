import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { fmt, gradeFor } from '@/lib/results';
import { termLabel, useGradingBands, useTerms } from '@/hooks/use-school-data';
import { ReportCardButton } from '@/components/results/report-card-button';

type Row = { score: number | null; is_exempt: boolean; component_id: string;
  assessment_components: { name: string; max_score: number; sort_order: number } | null;
  result_sheets: { class_subjects: { subjects: { name: string } | null } | null } | null };

/** Published results for one student. Access is enforced by the database (own / linked child, published only). */
export function ResultsView({ studentId }: { studentId: string }) {
  const { data: terms = [] } = useTerms();
  const { data: bands = [] } = useGradingBands();
  const [termId, setTermId] = useState('');
  const effectiveTerm = termId || (terms.find((t) => t.is_current) ?? terms[0])?.id || '';

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ['published_results', studentId, effectiveTerm], enabled: !!studentId && !!effectiveTerm,
    queryFn: async () => {
      const { data, error } = await supabase.from('score_entries')
        .select('score, is_exempt, component_id, assessment_components(name, max_score, sort_order), result_sheets!inner(term_id, status, class_subjects(subjects(name)))')
        .eq('student_id', studentId).eq('result_sheets.term_id', effectiveTerm).eq('result_sheets.status', 'published');
      if (error) throw error; return (data ?? []) as unknown as Row[];
    },
  });

  const table = useMemo(() => {
    const comps = new Map<string, { name: string; max: number; order: number }>();
    const subjects = new Map<string, { scores: Record<string, number | null>; exempt: boolean }>();
    rows.forEach((r) => {
      const c = r.assessment_components; if (!c) return;
      comps.set(r.component_id, { name: c.name, max: Number(c.max_score), order: c.sort_order });
      const name = r.result_sheets?.class_subjects?.subjects?.name ?? 'Subject';
      const s = subjects.get(name) ?? { scores: {}, exempt: false };
      s.scores[r.component_id] = r.score === null ? null : Number(r.score); s.exempt = s.exempt || r.is_exempt; subjects.set(name, s);
    });
    const cols = [...comps.entries()].sort((a, b) => a[1].order - b[1].order).map(([id, c]) => ({ id, ...c }));
    const list = [...subjects.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, s]) => {
      const complete = !s.exempt && cols.every((c) => s.scores[c.id] !== null && s.scores[c.id] !== undefined);
      const total = complete ? cols.reduce((a, c) => a + (s.scores[c.id] ?? 0), 0) : null;
      return { name, ...s, total, band: total === null ? null : gradeFor(total, bands) };
    });
    const totals = list.filter((l) => l.total !== null).map((l) => l.total as number);
    return { cols, list, average: totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : null };
  }, [rows, bands]);

  return (
    <div className="space-y-4">
      <div className="max-w-xs space-y-2"><Label>Term</Label>
        <Select value={effectiveTerm} onValueChange={setTermId}><SelectTrigger><SelectValue placeholder="Choose term" /></SelectTrigger>
          <SelectContent>{terms.map((t) => <SelectItem key={t.id} value={t.id}>{termLabel(t)}</SelectItem>)}</SelectContent></Select></div>
      <Card><CardContent className="p-0 overflow-x-auto">
        {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
          : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
          : table.list.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No published results for this term yet.</p>
          : (
            <Table>
              <TableHeader><TableRow><TableHead>Subject</TableHead>
                {table.cols.map((c) => <TableHead key={c.id} className="text-center">{c.name}<div className="text-xs font-normal text-muted-foreground">/{fmt(c.max)}</div></TableHead>)}
                <TableHead className="text-center">Total</TableHead><TableHead className="text-center">Grade</TableHead><TableHead>Remark</TableHead></TableRow></TableHeader>
              <TableBody>{table.list.map((s) => (
                <TableRow key={s.name}>
                  <TableCell className="font-medium">{s.name}</TableCell>
                  {table.cols.map((c) => <TableCell key={c.id} className="text-center">{s.exempt ? 'ABS' : s.scores[c.id] === null || s.scores[c.id] === undefined ? '-' : fmt(s.scores[c.id]!)}</TableCell>)}
                  <TableCell className="text-center font-semibold">{s.total === null ? '-' : fmt(s.total)}</TableCell>
                  <TableCell className="text-center font-semibold">{s.band?.letter ?? '-'}</TableCell>
                  <TableCell>{s.band?.remark ?? ''}</TableCell>
                </TableRow>))}</TableBody>
            </Table>
          )}
      </CardContent></Card>
      {table.list.length > 0 && <ReportCardButton studentId={studentId} termId={effectiveTerm} />}
      {table.average !== null && <p className="text-sm text-muted-foreground">Average across {table.list.filter((l) => l.total !== null).length} subject(s): <b>{fmt(Math.round(table.average * 100) / 100)}</b></p>}
    </div>
  );
}
