import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Loader2, Save, Send, Undo2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { SheetStatusBadge } from '@/components/results/status-badge';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { EDITABLE, fmt, gradeFor, SheetStatus, STATUS_LABEL, STATUS_TONE } from '@/lib/results';
import { termLabel, useGradingBands, useTerms } from '@/hooks/use-school-data';
import { useAuth } from '@/hooks/use-auth';

type Assignment = { id: string; class_id: string; classes: { name: string; level_id: string; levels: { uses_subject_enrollment: boolean } | null } | null; subjects: { name: string } | null };
type Sheet = { id: string; status: SheetStatus; rejection_reason: string | null; reopen_reason: string | null; resubmission_count: number };
type Comp = { id: string; code: string; name: string; max_score: number };
type Student = { id: string; admission_number: string; profiles: { full_name: string } | null };
type Entry = { student_id: string; component_id: string; score: number | null; is_exempt: boolean };
type Edit = { scores: Record<string, string>; exempt?: boolean };

export default function TeacherGrading() {
  const qc = useQueryClient();
  const { identity } = useAuth();
  const { data: terms = [] } = useTerms();
  const { data: bands = [] } = useGradingBands();
  const [assignmentId, setAssignmentId] = useState('');
  const [termId, setTermId] = useState('');
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [missing, setMissing] = useState<Set<string>>(new Set());

  useEffect(() => { if (!termId && terms.length) setTermId((terms.find((t) => t.is_current) ?? terms[0]).id); }, [terms, termId]);
  useEffect(() => { setEdits({}); setMissing(new Set()); }, [assignmentId, termId]);

  const { data: assignments = [], isLoading: loadingAssign } = useQuery({
    queryKey: ['my_assignments', identity?.profile_id],
    enabled: !!identity?.profile_id,
    queryFn: async () => {
      const { data, error } = await supabase.from('class_subjects')
        .select('id, class_id, classes(name, level_id, levels(uses_subject_enrollment)), subjects(name)')
        .eq('teacher_id', identity!.profile_id!).eq('is_active', true);
      if (error) throw error;
      return ((data ?? []) as unknown as Assignment[]).sort((a, b) => (a.classes?.name ?? '').localeCompare(b.classes?.name ?? ''));
    },
  });
  const assignment = assignments.find((a) => a.id === assignmentId);
  const term = terms.find((t) => t.id === termId);

  const sheetKey = ['sheet', assignmentId, termId];
  const { data: sheet, isLoading: loadingSheet } = useQuery({
    queryKey: sheetKey, enabled: !!assignmentId && !!termId,
    queryFn: async () => {
      const { data, error } = await supabase.from('result_sheets').select('id, status, rejection_reason, reopen_reason, resubmission_count')
        .eq('class_subject_id', assignmentId).eq('term_id', termId).maybeSingle();
      if (error) throw error;
      return (data ?? null) as Sheet | null;
    },
  });

  const { data: comps = [] } = useQuery({
    queryKey: ['components', assignment?.classes?.level_id], enabled: !!assignment,
    queryFn: async () => {
      const { data, error } = await supabase.from('assessment_components').select('id, code, name, max_score').eq('level_id', assignment!.classes!.level_id).order('sort_order');
      if (error) throw error;
      return (data ?? []).map((c: any) => ({ ...c, max_score: Number(c.max_score) })) as Comp[];
    },
  });

  const { data: students = [], isLoading: loadingStudents } = useQuery({
    queryKey: ['grading_students', assignmentId], enabled: !!assignment,
    queryFn: async () => {
      const { data, error } = await supabase.from('students').select('id, admission_number, profiles(full_name)')
        .eq('class_id', assignment!.class_id).eq('lifecycle_status', 'active').order('admission_number');
      if (error) throw error;
      let list = (data ?? []) as unknown as Student[];
      if (assignment!.classes?.levels?.uses_subject_enrollment) {
        const enr = await supabase.from('student_subject_enrollments').select('student_id').eq('class_subject_id', assignmentId);
        if (enr.error) throw enr.error;
        const ids = new Set((enr.data ?? []).map((e: any) => e.student_id));
        list = list.filter((s) => ids.has(s.id));
      }
      return list;
    },
  });

  const { data: entries = [] } = useQuery({
    queryKey: ['entries', sheet?.id], enabled: !!sheet?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from('score_entries').select('student_id, component_id, score, is_exempt').eq('sheet_id', sheet!.id);
      if (error) throw error;
      return (data ?? []).map((e: any) => ({ ...e, score: e.score === null ? null : Number(e.score) })) as Entry[];
    },
  });

  const saved = useMemo(() => {
    const m = new Map<string, Entry>();
    entries.forEach((e) => m.set(`${e.student_id}:${e.component_id}`, e));
    return m;
  }, [entries]);

  const canEdit = !!sheet && EDITABLE.includes(sheet.status) && !!term?.results_open;
  const isExempt = (sid: string) => edits[sid]?.exempt ?? comps.some((c) => saved.get(`${sid}:${c.id}`)?.is_exempt);
  const cellValue = (sid: string, c: Comp) => {
    const e = edits[sid]?.scores?.[c.id];
    if (e !== undefined) return e;
    const s = saved.get(`${sid}:${c.id}`)?.score;
    return s === null || s === undefined ? '' : String(s);
  };
  const setCell = (sid: string, cid: string, v: string) => setEdits((p) => ({ ...p, [sid]: { ...p[sid], scores: { ...(p[sid]?.scores ?? {}), [cid]: v } } }));
  const setExempt = (sid: string, v: boolean) => setEdits((p) => ({ ...p, [sid]: { scores: p[sid]?.scores ?? {}, exempt: v } }));
  const dirty = Object.keys(edits).length > 0;

  const buildPayload = () => {
    const payload: { student_id: string; component_id: string; score: number | null; is_exempt: boolean }[] = [];
    for (const sid of Object.keys(edits)) {
      const ex = isExempt(sid);
      for (const c of comps) {
        const raw = ex ? '' : cellValue(sid, c).trim();
        let score: number | null = null;
        if (raw !== '') {
          score = Number(raw);
          if (!Number.isFinite(score) || score < 0 || score > c.max_score) throw new Error(`${students.find((s) => s.id === sid)?.profiles?.full_name}: ${c.name} must be between 0 and ${c.max_score}.`);
        }
        payload.push({ student_id: sid, component_id: c.id, score, is_exempt: ex });
      }
    }
    return payload;
  };

  const refresh = () => { qc.invalidateQueries({ queryKey: sheetKey }); qc.invalidateQueries({ queryKey: ['entries'] }); };

  const open = useMutation({
    mutationFn: async () => { const { error } = await supabase.rpc('get_or_create_result_sheet', { p_class_subject: assignmentId, p_term: termId }); if (error) throw error; },
    onSuccess: refresh, onError: (e) => toast.error(errorMessage(e)),
  });
  const saveDraft = useMutation({
    mutationFn: async () => {
      const payload = buildPayload();
      if (!payload.length) return 0;
      const { error } = await supabase.rpc('save_scores', { p_sheet: sheet!.id, p_entries: payload });
      if (error) throw error;
      return payload.length;
    },
    onSuccess: (n) => { if (n) toast.success('Draft saved.'); setEdits({}); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const submit = useMutation({
    mutationFn: async () => {
      if (dirty) {
        const payload = buildPayload();
        const { error } = await supabase.rpc('save_scores', { p_sheet: sheet!.id, p_entries: payload });
        if (error) throw error;
        setEdits({});
      }
      const { data, error } = await supabase.rpc('submit_sheet', { p_sheet: sheet!.id });
      if (error) throw error;
      return data as { ok: boolean; error?: string; missing_count?: number; missing_sample?: { student_id: string; component_id: string }[] };
    },
    onSuccess: (r) => {
      refresh();
      if (r.ok) { setMissing(new Set()); toast.success('Results submitted for review.'); return; }
      if (r.error === 'no_students') { toast.error('There are no students on this sheet.'); return; }
      setMissing(new Set((r.missing_sample ?? []).map((m) => `${m.student_id}:${m.component_id}`)));
      toast.error(`${r.missing_count} score(s) are missing. Fill them (or mark the student absent) and submit again.`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const recall = useMutation({
    mutationFn: async () => { const { error } = await supabase.rpc('recall_sheet', { p_sheet: sheet!.id }); if (error) throw error; },
    onSuccess: () => { toast.success('Recalled. You can edit again.'); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const rowTotal = (sid: string): number | null => {
    if (isExempt(sid)) return null;
    let t = 0;
    for (const c of comps) { const v = cellValue(sid, c).trim(); if (v === '' || !Number.isFinite(Number(v))) return null; t += Number(v); }
    return t;
  };
  const busy = saveDraft.isPending || submit.isPending || recall.isPending;

  return (
    <ProtectedRoute requiredRole="teacher">
      <DashboardLayout role="teacher">
        <PageHeader title="Grading" subtitle="Enter scores, save drafts and submit for the principal's review" />
        <div className="grid gap-4 sm:grid-cols-2 max-w-2xl mb-6">
          <div className="space-y-2"><Label>Class and subject</Label>
            <Select value={assignmentId} onValueChange={setAssignmentId}>
              <SelectTrigger><SelectValue placeholder={loadingAssign ? 'Loading...' : assignments.length ? 'Choose class / subject' : 'No assignments yet'} /></SelectTrigger>
              <SelectContent>{assignments.map((a) => <SelectItem key={a.id} value={a.id}>{a.classes?.name} - {a.subjects?.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2"><Label>Term</Label>
            <Select value={termId} onValueChange={setTermId}>
              <SelectTrigger><SelectValue placeholder="Choose term" /></SelectTrigger>
              <SelectContent>{terms.map((t) => <SelectItem key={t.id} value={t.id}>{termLabel(t)}{t.is_current ? ' (current)' : ''}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        {!loadingAssign && assignments.length === 0 && <p className="text-sm text-muted-foreground">You have no class/subject assignments yet. Ask the administrator to assign you.</p>}

        {assignment && term && (loadingSheet ? <Loader2 className="w-5 h-5 animate-spin" /> : !sheet ? (
          <Card><CardContent className="p-6 space-y-3">
            {term.results_open
              ? <><p className="text-sm">No result sheet has been started for {assignment.classes?.name} - {assignment.subjects?.name} in this term.</p>
                  <Button onClick={() => open.mutate()} disabled={open.isPending}>{open.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Start result sheet</Button></>
              : <p className="text-sm text-muted-foreground">Result entry is closed for this term and no sheet was started.</p>}
          </CardContent></Card>
        ) : (
          <div className="space-y-4">
            <div className={`rounded-lg border p-3 text-sm flex flex-wrap items-center gap-3 ${STATUS_TONE[sheet.status]}`}>
              <SheetStatusBadge status={sheet.status} /><span>{STATUS_LABEL[sheet.status]}</span>
              {sheet.status === 'rejected' && sheet.rejection_reason && <span className="font-medium">Reason: {sheet.rejection_reason}</span>}
              {sheet.status === 'reopened' && sheet.reopen_reason && <span className="font-medium">Reason: {sheet.reopen_reason}</span>}
              {!term.results_open && <span className="flex items-center gap-1"><AlertTriangle className="w-4 h-4" />Result entry is closed for this term.</span>}
              {sheet.status === 'submitted' && <span>Waiting for the principal. You can recall it to edit.</span>}
              {sheet.status === 'approved' && <span>Approved. Contact the administrator if a correction is needed.</span>}
              {sheet.status === 'published' && <span><CheckCircle2 className="w-4 h-4 inline mr-1" />Visible to students and parents.</span>}
            </div>

            <Card><CardContent className="p-0 overflow-x-auto">
              {loadingStudents ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
                : students.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No active students in this class{assignment.classes?.levels?.uses_subject_enrollment ? ' have chosen this subject' : ''}.</p>
                : (
                  <Table>
                    <TableHeader><TableRow>
                      <TableHead className="min-w-48">Student</TableHead>
                      {comps.map((c) => <TableHead key={c.id} className="text-center">{c.name}<div className="text-xs font-normal text-muted-foreground">/{fmt(c.max_score)}</div></TableHead>)}
                      <TableHead className="text-center">Absent</TableHead><TableHead className="text-center">Total</TableHead><TableHead className="text-center">Grade</TableHead>
                    </TableRow></TableHeader>
                    <TableBody>
                      {students.map((s) => {
                        const ex = isExempt(s.id); const total = rowTotal(s.id); const band = total === null ? null : gradeFor(total, bands);
                        return (
                          <TableRow key={s.id}>
                            <TableCell><div className="font-medium">{s.profiles?.full_name}</div><div className="text-xs font-mono text-muted-foreground">{s.admission_number}</div></TableCell>
                            {comps.map((c) => {
                              const bad = missing.has(`${s.id}:${c.id}`);
                              return (
                                <TableCell key={c.id} className="text-center">
                                  <Input inputMode="decimal" className={`w-20 mx-auto text-center ${bad ? 'border-destructive ring-1 ring-destructive' : ''}`} aria-label={`${s.profiles?.full_name} ${c.name}`}
                                    value={ex ? '' : cellValue(s.id, c)} disabled={!canEdit || ex || busy} placeholder={ex ? '-' : ''}
                                    onChange={(e) => setCell(s.id, c.id, e.target.value)} />
                                </TableCell>
                              );
                            })}
                            <TableCell className="text-center"><input type="checkbox" aria-label={`${s.profiles?.full_name} absent or exempt`} checked={ex} disabled={!canEdit || busy} onChange={(e) => setExempt(s.id, e.target.checked)} /></TableCell>
                            <TableCell className="text-center font-medium">{total === null ? '-' : fmt(total)}</TableCell>
                            <TableCell className="text-center">{band ? <span title={band.remark}>{band.letter}</span> : '-'}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
            </CardContent></Card>

            <div className="flex flex-wrap gap-2">
              {canEdit && <>
                <Button variant="outline" onClick={() => saveDraft.mutate()} disabled={!dirty || busy}>{saveDraft.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}Save draft</Button>
                <Button onClick={() => { if (confirm('Submit these results for review? You will not be able to edit them unless you recall or the principal rejects them.')) submit.mutate(); }} disabled={busy || students.length === 0}>
                  {submit.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}Submit for review</Button>
              </>}
              {sheet.status === 'submitted' && <Button variant="outline" onClick={() => recall.mutate()} disabled={busy}><Undo2 className="w-4 h-4 mr-2" />Recall to edit</Button>}
              {dirty && canEdit && <span className="text-sm text-amber-700 self-center">You have unsaved changes.</span>}
            </div>
          </div>
        ))}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
