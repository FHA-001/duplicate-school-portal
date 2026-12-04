import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, Eye, History, Loader2, RotateCcw, Send, Undo2, XCircle } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { SheetStatusBadge } from '@/components/results/status-badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { dateTime, fmt, gradeFor, SheetStatus, STATUS_SHORT } from '@/lib/results';
import { termLabel, useClasses, useGradingBands, useTerms } from '@/hooks/use-school-data';

type SheetRow = {
  id: string; status: SheetStatus; revision: number; resubmission_count: number; submitted_at: string | null; rejection_reason: string | null; reopen_reason: string | null;
  class_subjects: { class_id: string; classes: { name: string; level_id: string } | null; subjects: { name: string } | null; teachers: { profiles: { full_name: string } | null } | null } | null;
};
type Action = { kind: 'reject' | 'reopen' | 'unpublish'; sheet: SheetRow };
const ALL = '__all__';
const STATUS_ORDER: SheetStatus[] = ['submitted', 'rejected', 'approved', 'published', 'reopened', 'draft'];
const ACTION_COPY = {
  reject: { title: 'Reject results', hint: 'The teacher will see this reason and must correct and resubmit.', btn: 'Reject', rpc: 'reject_sheet' },
  reopen: { title: 'Reopen for correction', hint: 'The sheet returns to the teacher for editing. Students and parents stop seeing it until it is approved and published again.', btn: 'Reopen', rpc: 'reopen_sheet' },
  unpublish: { title: 'Unpublish results', hint: 'Students and parents will no longer see these results. The sheet returns to Approved.', btn: 'Unpublish', rpc: 'unpublish_sheet' },
} as const;

function SheetDetail({ sheet, onClose }: { sheet: SheetRow; onClose: () => void }) {
  const { data: bands = [] } = useGradingBands();
  const levelId = sheet.class_subjects?.classes?.level_id;
  const { data: comps = [] } = useQuery({
    queryKey: ['components', levelId], enabled: !!levelId,
    queryFn: async () => { const { data, error } = await supabase.from('assessment_components').select('id, name, max_score').eq('level_id', levelId!).order('sort_order'); if (error) throw error; return (data ?? []).map((c: any) => ({ ...c, max_score: Number(c.max_score) })); },
  });
  const { data: entries = [], isLoading } = useQuery({
    queryKey: ['sheet_entries', sheet.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('score_entries').select('student_id, component_id, score, is_exempt, students(admission_number, profiles(full_name))').eq('sheet_id', sheet.id);
      if (error) throw error; return (data ?? []) as any[];
    },
  });
  const { data: events = [] } = useQuery({
    queryKey: ['sheet_events', sheet.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('result_sheet_events').select('id, event_type, from_status, to_status, reason, created_at, profiles(full_name)').eq('sheet_id', sheet.id).order('created_at');
      if (error) throw error; return (data ?? []) as any[];
    },
  });
  const rows = useMemo(() => {
    type R = { name: string; adm: string; vals: Record<string, number | null>; exempt: boolean };
    const m = new Map<string, R>();
    entries.forEach((e) => {
      const r: R = m.get(e.student_id) ?? { name: e.students?.profiles?.full_name ?? '', adm: e.students?.admission_number ?? '', vals: {} as Record<string, number | null>, exempt: false };
      r.vals[e.component_id] = e.score === null ? null : Number(e.score); r.exempt = r.exempt || e.is_exempt; m.set(e.student_id, r);
    });
    return [...m.entries()].map(([id, r]) => ({ id, ...r })).sort((a, b) => a.adm.localeCompare(b.adm));
  }, [entries]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{sheet.class_subjects?.classes?.name} - {sheet.class_subjects?.subjects?.name}</DialogTitle>
          <DialogDescription>Teacher: {sheet.class_subjects?.teachers?.profiles?.full_name ?? 'Unassigned'} · Revision {sheet.revision} · Resubmissions {sheet.resubmission_count}</DialogDescription>
        </DialogHeader>
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : rows.length === 0 ? <p className="text-sm text-muted-foreground">No scores have been saved on this sheet yet.</p> : (
          <div className="overflow-x-auto"><Table>
            <TableHeader><TableRow><TableHead>Student</TableHead>{comps.map((c: any) => <TableHead key={c.id} className="text-center">{c.name}<div className="text-xs font-normal text-muted-foreground">/{fmt(c.max_score)}</div></TableHead>)}<TableHead className="text-center">Total</TableHead><TableHead className="text-center">Grade</TableHead></TableRow></TableHeader>
            <TableBody>{rows.map((r) => {
              const filled = comps.every((c: any) => r.vals[c.id] !== null && r.vals[c.id] !== undefined);
              const total = comps.reduce((a: number, c: any) => a + (r.vals[c.id] ?? 0), 0);
              return (
                <TableRow key={r.id}>
                  <TableCell><div className="font-medium">{r.name}</div><div className="text-xs font-mono text-muted-foreground">{r.adm}</div></TableCell>
                  {comps.map((c: any) => <TableCell key={c.id} className="text-center">{r.exempt ? 'ABS' : r.vals[c.id] === null || r.vals[c.id] === undefined ? <span className="text-destructive">missing</span> : fmt(r.vals[c.id]!)}</TableCell>)}
                  <TableCell className="text-center font-medium">{r.exempt || !filled ? '-' : fmt(total)}</TableCell>
                  <TableCell className="text-center">{r.exempt || !filled ? '-' : gradeFor(total, bands)?.letter ?? '-'}</TableCell>
                </TableRow>
              );
            })}</TableBody>
          </Table></div>
        )}
        <div className="space-y-2">
          <h4 className="text-sm font-semibold flex items-center gap-2"><History className="w-4 h-4" />History</h4>
          {events.length === 0 ? <p className="text-sm text-muted-foreground">No history yet.</p> : (
            <ul className="text-sm space-y-1">{events.map((e) => (
              <li key={e.id} className="flex flex-wrap gap-x-2"><span className="text-muted-foreground">{dateTime(e.created_at)}</span><b className="capitalize">{String(e.event_type).replace('_', ' ')}</b>
                <span>by {e.profiles?.full_name ?? 'system'}</span>{e.reason && <span className="italic">“{e.reason}”</span>}</li>))}</ul>
          )}
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminGrades() {
  const qc = useQueryClient();
  const { data: terms = [] } = useTerms();
  const { data: classes = [] } = useClasses();
  const [termId, setTermId] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('submitted');
  const [viewing, setViewing] = useState<SheetRow | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [publishClass, setPublishClass] = useState('');
  const effectiveTerm = termId || (terms.find((t) => t.is_current) ?? terms[0])?.id || '';

  const { data: sheets = [], isLoading, error } = useQuery({
    queryKey: ['review_sheets', effectiveTerm], enabled: !!effectiveTerm,
    queryFn: async () => {
      const { data, error } = await supabase.from('result_sheets')
        .select('id, status, revision, resubmission_count, submitted_at, rejection_reason, reopen_reason, class_subjects(class_id, classes(name, level_id), subjects(name), teachers(profiles(full_name)))')
        .eq('term_id', effectiveTerm).order('submitted_at', { ascending: false, nullsFirst: false });
      if (error) throw error; return (data ?? []) as unknown as SheetRow[];
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['review_sheets'] });
  const counts = useMemo(() => { const c: Record<string, number> = {}; sheets.forEach((s) => { c[s.status] = (c[s.status] ?? 0) + 1; }); return c; }, [sheets]);
  const shown = sheets.filter((s) => statusFilter === ALL || s.status === statusFilter);
  const approvedInClass = sheets.filter((s) => s.status === 'approved' && s.class_subjects?.class_id === publishClass).length;

  const approve = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.rpc('approve_sheet', { p_sheet: id }); if (error) throw error; },
    onSuccess: () => { toast.success('Approved.'); refresh(); }, onError: (e) => toast.error(errorMessage(e)),
  });
  const withReason = useMutation({
    mutationFn: async ({ a, text }: { a: Action; text: string }) => {
      const copy = ACTION_COPY[a.kind];
      const args = a.kind === 'reject' ? { p_sheet: a.sheet.id, p_reason: text } : { p_sheet: a.sheet.id, p_reason: text };
      const { error } = await supabase.rpc(copy.rpc, args); if (error) throw error;
    },
    onSuccess: () => { toast.success('Done.'); setAction(null); setReason(''); refresh(); }, onError: (e) => toast.error(errorMessage(e)),
  });
  const publish = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('publish_class_results', { p_class: publishClass, p_term: effectiveTerm });
      if (error) throw error; return data as { published: number; not_yet_published: number; subjects_without_sheet: number };
    },
    onSuccess: (r) => {
      toast.success(`${r.published} subject sheet(s) published.`);
      if (r.not_yet_published || r.subjects_without_sheet) toast.message(`Not yet published: ${r.not_yet_published} sheet(s) still in review/draft; ${r.subjects_without_sheet} subject(s) with no sheet.`);
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Result Review" subtitle="Review teacher submissions, approve or reject, and publish to students and parents" />
        <div className="max-w-xs mb-4 space-y-2"><Label>Term</Label>
          <Select value={effectiveTerm} onValueChange={setTermId}><SelectTrigger><SelectValue placeholder="Choose term" /></SelectTrigger>
            <SelectContent>{terms.map((t) => <SelectItem key={t.id} value={t.id}>{termLabel(t)}{t.is_current ? ' (current)' : ''}</SelectItem>)}</SelectContent></Select>
        </div>

        <div className="flex flex-wrap gap-2 mb-4">
          {STATUS_ORDER.map((s) => (
            <button key={s} onClick={() => setStatusFilter(s)} className={`rounded-lg border px-3 py-2 text-sm ${statusFilter === s ? 'border-primary bg-primary/10 font-semibold' : 'hover:bg-muted'}`}>
              {STATUS_SHORT[s]} <span className="ml-1 text-muted-foreground">{counts[s] ?? 0}</span>
            </button>))}
          <button onClick={() => setStatusFilter(ALL)} className={`rounded-lg border px-3 py-2 text-sm ${statusFilter === ALL ? 'border-primary bg-primary/10 font-semibold' : 'hover:bg-muted'}`}>All <span className="ml-1 text-muted-foreground">{sheets.length}</span></button>
        </div>

        <Card className="mb-4">
          <CardHeader className="pb-3"><CardTitle className="text-base">Publish results</CardTitle><CardDescription>Publishes every <b>approved</b> subject sheet of a class for this term. Students and parents can then see them.</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <div className="space-y-2 min-w-52"><Label>Class</Label>
              <Select value={publishClass} onValueChange={setPublishClass}><SelectTrigger><SelectValue placeholder="Choose class" /></SelectTrigger>
                <SelectContent>{classes.filter((c) => c.is_active).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
            <Button disabled={!publishClass || approvedInClass === 0 || publish.isPending}
              onClick={() => { if (confirm(`Publish ${approvedInClass} approved subject sheet(s) now? Students and parents will be notified.`)) publish.mutate(); }}>
              {publish.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}Publish {publishClass ? `(${approvedInClass} approved)` : ''}</Button>
          </CardContent>
        </Card>

        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
            : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">{statusFilter === 'submitted' ? 'Nothing is waiting for review.' : 'No sheets in this view.'}</p>
            : (
              <Table>
                <TableHeader><TableRow><TableHead>Class</TableHead><TableHead>Subject</TableHead><TableHead>Teacher</TableHead><TableHead>Status</TableHead><TableHead>Submitted</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                <TableBody>{shown.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.class_subjects?.classes?.name}</TableCell>
                    <TableCell>{s.class_subjects?.subjects?.name}</TableCell>
                    <TableCell>{s.class_subjects?.teachers?.profiles?.full_name ?? '-'}</TableCell>
                    <TableCell><SheetStatusBadge status={s.status} />{s.resubmission_count > 0 && <span className="ml-2 text-xs text-muted-foreground">resubmitted {s.resubmission_count}x</span>}</TableCell>
                    <TableCell className="text-sm">{dateTime(s.submitted_at)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button size="sm" variant="ghost" onClick={() => setViewing(s)}><Eye className="w-4 h-4 mr-1" />View</Button>
                      {s.status === 'submitted' && <>
                        <Button size="sm" variant="ghost" disabled={approve.isPending} onClick={() => approve.mutate(s.id)}><CheckCircle2 className="w-4 h-4 mr-1" />Approve</Button>
                        <Button size="sm" variant="ghost" onClick={() => { setAction({ kind: 'reject', sheet: s }); setReason(''); }}><XCircle className="w-4 h-4 mr-1" />Reject</Button></>}
                      {(s.status === 'approved' || s.status === 'published') && <Button size="sm" variant="ghost" onClick={() => { setAction({ kind: 'reopen', sheet: s }); setReason(''); }}><RotateCcw className="w-4 h-4 mr-1" />Reopen</Button>}
                      {s.status === 'published' && <Button size="sm" variant="ghost" onClick={() => { setAction({ kind: 'unpublish', sheet: s }); setReason(''); }}><Undo2 className="w-4 h-4 mr-1" />Unpublish</Button>}
                    </TableCell>
                  </TableRow>))}</TableBody>
              </Table>
            )}
        </CardContent></Card>

        {viewing && <SheetDetail sheet={viewing} onClose={() => setViewing(null)} />}

        <Dialog open={!!action} onOpenChange={(o) => !o && !withReason.isPending && setAction(null)}>
          <DialogContent>
            {action && <>
              <DialogHeader><DialogTitle>{ACTION_COPY[action.kind].title}</DialogTitle>
                <DialogDescription>{action.sheet.class_subjects?.classes?.name} - {action.sheet.class_subjects?.subjects?.name}. {ACTION_COPY[action.kind].hint}</DialogDescription></DialogHeader>
              <div className="space-y-2"><Label>Reason (required, at least 5 characters)</Label>
                <Textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain clearly what must be corrected" /></div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setAction(null)} disabled={withReason.isPending}>Cancel</Button>
                <Button variant={action.kind === 'reject' ? 'destructive' : 'default'} disabled={withReason.isPending || reason.trim().length < 5} onClick={() => withReason.mutate({ a: action, text: reason.trim() })}>
                  {withReason.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{ACTION_COPY[action.kind].btn}</Button>
              </DialogFooter></>}
          </DialogContent>
        </Dialog>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
