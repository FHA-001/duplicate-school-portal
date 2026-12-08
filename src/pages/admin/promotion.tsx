import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, Sparkles, TrendingUp } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { fetchAll } from '@/lib/fetch-all';
import { useClasses } from '@/hooks/use-school-data';

const STAY = '__stay__'; const GRAD = '__grad__';
type Student = { id: string; class_id: string; admission_number: string; profiles: { full_name: string } | null };

/** Suggest the next class by raising the first number in the name: "JSS 1A" -> "JSS 2A". */
function suggestNext(name: string, names: Map<string, string>): string | null {
  const m = name.match(/\d+/); if (!m) return null;
  const next = name.replace(/\d+/, String(Number(m[0]) + 1));
  return names.get(next.trim().toLowerCase()) ?? null;
}

export default function AdminPromotion() {
  const qc = useQueryClient();
  const { data: classes = [] } = useClasses();
  const active = useMemo(() => classes.filter((c) => c.is_active), [classes]);
  const { data: students = [], isLoading } = useQuery({
    queryKey: ['promotion_students'],
    queryFn: () => fetchAll<Student>((f, t) => supabase.from('students').select('id, class_id, admission_number, profiles(full_name)').eq('lifecycle_status', 'active').not('class_id', 'is', null).order('admission_number').range(f, t)),
  });
  const [plan, setPlan] = useState<Record<string, string>>({});          // class id -> STAY | GRAD | target class id
  const [keep, setKeep] = useState<Set<string>>(new Set());              // students who repeat
  const [picking, setPicking] = useState<string | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<{ moved: number; graduated: number; kept_back: number } | null>(null);

  const counts = useMemo(() => { const m = new Map<string, number>(); students.forEach((s) => m.set(s.class_id, (m.get(s.class_id) ?? 0) + 1)); return m; }, [students]);
  const rows = active.filter((c) => (counts.get(c.id) ?? 0) > 0);
  const action = (id: string) => plan[id] ?? STAY;
  const moves = rows.filter((c) => action(c.id) !== STAY);
  const className = (id: string) => classes.find((c) => c.id === id)?.name ?? '?';
  const keptIn = (cid: string) => students.filter((s) => s.class_id === cid && keep.has(s.id)).length;
  const movingCount = moves.reduce((a, c) => a + (counts.get(c.id) ?? 0) - keptIn(c.id), 0);
  const gradCount = moves.filter((c) => action(c.id) === GRAD).reduce((a, c) => a + (counts.get(c.id) ?? 0) - keptIn(c.id), 0);

  const suggest = () => {
    const names = new Map(active.map((c) => [c.name.trim().toLowerCase(), c.id])); const p: Record<string, string> = {};
    rows.forEach((c) => { const t = suggestNext(c.name, names); if (t && t !== c.id) p[c.id] = t; });
    setPlan(p); toast.message(`Suggested ${Object.keys(p).length} move(s). Classes with no obvious next class were left unchanged - set those yourself (or choose Graduate for the final year).`);
  };
  // classes receiving students from a move while NOT moving themselves => merge warning
  const merges = moves.filter((c) => { const t = action(c.id); return t !== GRAD && action(t) === STAY && (counts.get(t) ?? 0) > 0; });

  const promote = useMutation({
    mutationFn: async () => {
      const payload = moves.map((c) => (action(c.id) === GRAD ? { from: c.id, graduate: true } : { from: c.id, to: action(c.id) }));
      const { data, error } = await supabase.rpc('promote_students', { p_moves: payload, p_keep: [...keep] });
      if (error) throw error; return data as { moved: number; graduated: number; kept_back: number };
    },
    onSuccess: (r) => { setDone(r); setConfirming(false); setConfirmText(''); setPlan({}); setKeep(new Set()); ['promotion_students', 'students', 'classes'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="End-of-Session Promotion" subtitle="Move whole classes up to the next class in one step"
          actions={<Button variant="outline" onClick={suggest} disabled={!rows.length}><Sparkles className="w-4 h-4 mr-2" />Suggest next classes</Button>} />
        <Card className="mb-4 border-amber-300"><CardContent className="p-4 text-sm space-y-1">
          <div className="font-semibold flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-600" />Before you promote</div>
          <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
            <li>All results for the term are <b>published</b> and report cards are downloaded.</li>
            <li>School fees for the finishing session are settled: a student's fee figures follow their <b>current</b> class, and unpaid balances are not carried forward.</li>
            <li>Past results and report cards stay visible to students and parents after they move. Graduated students keep their login to see old results.</li>
            <li>Students who repeat a class: use "Repeating" on that class before you promote.</li>
          </ul></CardContent></Card>
        {done && <Card className="mb-4 border-green-400"><CardContent className="p-4 text-sm"><b>Promotion complete.</b> {done.moved} student(s) moved up, {done.graduated} graduated, {done.kept_back} kept back. Recorded in the Audit Log.</CardContent></Card>}

        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : rows.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No classes with active students.</p> : (
            <Table><TableHeader><TableRow><TableHead>Class</TableHead><TableHead className="text-right">Active students</TableHead><TableHead className="min-w-64">What happens</TableHead><TableHead className="text-right">Repeating</TableHead></TableRow></TableHeader>
              <TableBody>{rows.map((c) => (
                <TableRow key={c.id}><TableCell className="font-medium">{c.name}</TableCell><TableCell className="text-right">{counts.get(c.id)}</TableCell>
                  <TableCell>
                    <Select value={action(c.id)} onValueChange={(v) => setPlan({ ...plan, [c.id]: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value={STAY}>Stay in this class</SelectItem><SelectItem value={GRAD}>Graduate (leave the school)</SelectItem>
                        {active.filter((t) => t.id !== c.id).map((t) => <SelectItem key={t.id} value={t.id}>Move to {t.name}</SelectItem>)}</SelectContent></Select></TableCell>
                  <TableCell className="text-right">{action(c.id) !== STAY ? <Button size="sm" variant="ghost" onClick={() => setPicking(c.id)}>{keptIn(c.id) > 0 ? <Badge>{keptIn(c.id)} repeating</Badge> : 'Choose'}</Button> : <span className="text-muted-foreground">-</span>}</TableCell></TableRow>))}</TableBody></Table>)}
        </CardContent></Card>

        {merges.length > 0 && <p className="text-sm text-amber-700 mt-3">Note: {merges.map((c) => `${c.name} moves into ${className(action(c.id))}, which is not moving, so both groups will share that class`).join('; ')}.</p>}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button disabled={!moves.length || promote.isPending} onClick={() => setConfirming(true)}><TrendingUp className="w-4 h-4 mr-2" />Review and promote ({movingCount} student{movingCount === 1 ? '' : 's'})</Button>
          {moves.length > 0 && <span className="text-sm text-muted-foreground">{movingCount - gradCount} move up · {gradCount} graduate · {keep.size} repeat</span>}
        </div>

        <Dialog open={!!picking} onOpenChange={(o) => !o && setPicking(null)}>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Repeating students: {picking ? className(picking) : ''}</DialogTitle><DialogDescription>Tick the students who will repeat this class. They stay where they are.</DialogDescription></DialogHeader>
            <div className="divide-y rounded-lg border">{students.filter((s) => s.class_id === picking).map((s) => (
              <label key={s.id} className="flex items-center gap-3 p-2 text-sm cursor-pointer hover:bg-muted/50">
                <input type="checkbox" checked={keep.has(s.id)} onChange={() => setKeep((p) => { const n = new Set(p); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })} />
                <span className="font-medium">{s.profiles?.full_name}</span><span className="font-mono text-xs text-muted-foreground">{s.admission_number}</span></label>))}</div>
            <DialogFooter><Button onClick={() => setPicking(null)}>Done</Button></DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={confirming} onOpenChange={(o) => !o && !promote.isPending && setConfirming(false)}>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>Confirm promotion</DialogTitle><DialogDescription>This changes the class of {movingCount} student(s). It cannot be undone in one click (you would have to move students back individually).</DialogDescription></DialogHeader>
            <ul className="text-sm space-y-1">{moves.map((c) => <li key={c.id}><b>{c.name}</b> ({(counts.get(c.id) ?? 0) - keptIn(c.id)}) &rarr; {action(c.id) === GRAD ? 'Graduate' : className(action(c.id))}{keptIn(c.id) > 0 ? ` · ${keptIn(c.id)} repeat` : ''}</li>)}</ul>
            <div className="space-y-2"><p className="text-sm">Type <b>PROMOTE</b> to confirm:</p><Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" /></div>
            <DialogFooter><Button variant="outline" onClick={() => setConfirming(false)} disabled={promote.isPending}>Cancel</Button>
              <Button disabled={confirmText.trim().toUpperCase() !== 'PROMOTE' || promote.isPending} onClick={() => promote.mutate()}>{promote.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Promote now</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
