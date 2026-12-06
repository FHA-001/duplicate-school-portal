import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import JSZip from 'jszip';
import { toast } from 'sonner';
import { FileDown, Loader2, Package } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { ReportCardButton } from '@/components/results/report-card-button';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { fetchAll } from '@/lib/fetch-all';
import { buildReportCardDoc, loadReportCardData, loadSharedAssets, reportCardFileName } from '@/lib/report-card';
import { termLabel, useClasses, useTerms } from '@/hooks/use-school-data';

export default function AdminReportCards() {
  const { data: classes = [] } = useClasses();
  const { data: terms = [] } = useTerms();
  const [classId, setClassId] = useState('');
  const [termId, setTermId] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const effTerm = termId || (terms.find((t) => t.is_current) ?? terms[0])?.id || '';

  const { data, isLoading, error } = useQuery({
    queryKey: ['report_cards_class', classId, effTerm], enabled: !!classId && !!effTerm,
    queryFn: async () => {
      const [students, sheets] = await Promise.all([
        fetchAll<any>((f, t) => supabase.from('students').select('id, admission_number, profiles(full_name)').eq('class_id', classId).eq('lifecycle_status', 'active').order('admission_number').range(f, t)),
        supabase.from('result_sheets').select('id, class_subjects!inner(class_id)').eq('term_id', effTerm).eq('status', 'published').eq('class_subjects.class_id', classId),
      ]);
      if (sheets.error) throw sheets.error;
      const ids = (sheets.data ?? []).map((s: any) => s.id);
      const entries = ids.length ? await fetchAll<any>((f, t) => supabase.from('score_entries').select('student_id, sheet_id').in('sheet_id', ids).order('id').range(f, t)) : [];
      const per = new Map<string, Set<string>>();
      entries.forEach((e) => { const s = per.get(e.student_id) ?? new Set<string>(); s.add(e.sheet_id); per.set(e.student_id, s); });
      return { students, publishedSubjects: ids.length, perStudent: per };
    },
  });
  const ready = useMemo(() => (data?.students ?? []).filter((s) => (data?.perStudent.get(s.id)?.size ?? 0) > 0), [data]);

  const downloadAll = async () => {
    if (!data || !ready.length) return;
    setProgress({ done: 0, total: ready.length });
    try {
      const shared = await loadSharedAssets();
      const zip = new JSZip(); let done = 0;
      for (const s of ready) {
        const card = await loadReportCardData(s.id, effTerm, shared);
        zip.file(reportCardFileName(card), buildReportCardDoc(card).output('arraybuffer'));
        setProgress({ done: ++done, total: ready.length });
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const cls = classes.find((c) => c.id === classId)?.name ?? 'class';
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Report cards - ${cls} - ${terms.find((t) => t.id === effTerm)?.name ?? ''}.zip`.replace(/[\\/:*?"<>|]+/g, '-');
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast.success(`${ready.length} report card(s) downloaded.`);
    } catch (e) { toast.error(errorMessage(e)); } finally { setProgress(null); }
  };

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Report Cards" subtitle="Print report cards for a class (published results only)"
          actions={<Button onClick={downloadAll} disabled={!ready.length || !!progress}>{progress ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Package className="w-4 h-4 mr-2" />}{progress ? `Building ${progress.done}/${progress.total}...` : `Download all (${ready.length}) as ZIP`}</Button>} />
        <div className="grid gap-4 sm:grid-cols-2 max-w-2xl mb-6">
          <div className="space-y-2"><Label>Class</Label>
            <Select value={classId} onValueChange={setClassId}><SelectTrigger><SelectValue placeholder="Choose class" /></SelectTrigger><SelectContent>{classes.filter((c) => c.is_active).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label>Term</Label>
            <Select value={effTerm} onValueChange={setTermId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{terms.map((t) => <SelectItem key={t.id} value={t.id}>{termLabel(t)}</SelectItem>)}</SelectContent></Select></div>
        </div>
        {!classId ? <p className="text-sm text-muted-foreground">Choose a class.</p> : (
          <Card><CardContent className="p-0 overflow-x-auto">
            {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
              : !data || data.students.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No active students in this class.</p> : (
                <Table><TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Admission no.</TableHead><TableHead>Published subjects</TableHead><TableHead className="text-right">Report card</TableHead></TableRow></TableHeader>
                  <TableBody>{data.students.map((s) => {
                    const n = data.perStudent.get(s.id)?.size ?? 0;
                    return (<TableRow key={s.id}><TableCell className="font-medium">{s.profiles?.full_name}</TableCell><TableCell className="font-mono text-sm">{s.admission_number}</TableCell>
                      <TableCell>{n} of {data.publishedSubjects}</TableCell>
                      <TableCell className="text-right">{n > 0 ? <ReportCardButton studentId={s.id} termId={effTerm} /> : <span className="text-sm text-muted-foreground">No published results</span>}</TableCell></TableRow>);
                  })}</TableBody></Table>)}
          </CardContent></Card>)}
        <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1"><FileDown className="w-3 h-3" />Reports use the school name, logo, colour and signature set in Settings. Only published subjects appear.</p>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
