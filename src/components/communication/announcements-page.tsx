import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Megaphone, Plus, Trash2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { CustomSessionGuard } from '@/components/shared/custom-session-guard';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { dateTime } from '@/lib/results';
import { AppRole } from '@/lib/auth';
import { useAuth } from '@/hooks/use-auth';
import { useClasses, useMyTeachingClasses } from '@/hooks/use-school-data';

type Audience = 'teacher' | 'parent' | 'student' | 'accountant';
const AUDIENCE_LABEL: Record<Audience, string> = { teacher: 'Teachers', parent: 'Parents', student: 'Students', accountant: 'Accountants' };
// What each role may address (mirrors the database rules, which are the real enforcement)
const CAN_ADDRESS: Partial<Record<AppRole, Audience[]>> = {
  admin: ['teacher', 'parent', 'student', 'accountant'], teacher: ['student', 'parent'], accountant: ['parent'],
};
const WHOLE = '__whole__';

type Row = { id: string; title: string; body: string; audience: Audience[]; class_id: string | null; created_by: string; created_at: string;
  classes: { name: string } | null; profiles: { full_name: string } | null };

export function AnnouncementsPage({ role }: { role: AppRole }) {
  const qc = useQueryClient();
  const { identity } = useAuth();
  const allowed = CAN_ADDRESS[role];
  const { data: allClasses = [] } = useClasses();
  const { data: myClasses = [] } = useMyTeachingClasses();
  const classOptions = role === 'teacher' ? myClasses : allClasses.filter((c) => c.is_active);

  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<Audience[]>(allowed && allowed.length === 1 ? allowed : []);
  const [classId, setClassId] = useState<string>(role === 'teacher' ? '' : WHOLE);

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ['announcements'],
    queryFn: async () => {
      const { data, error } = await supabase.from('announcements')
        .select('id, title, body, audience, class_id, created_by, created_at, classes(name), profiles(full_name)')
        .order('created_at', { ascending: false }).limit(100);
      if (error) throw error; return (data ?? []) as unknown as Row[];
    },
  });

  const post = useMutation({
    mutationFn: async () => {
      if (!identity?.profile_id) throw new Error('Please sign in again.');
      if (title.trim().length < 3) throw new Error('Enter a title.');
      if (body.trim().length < 3) throw new Error('Write the announcement.');
      if (audience.length === 0) throw new Error('Choose who should receive it.');
      if (role === 'teacher' && !classId) throw new Error('Choose the class.');
      const { error } = await supabase.from('announcements').insert({
        title: title.trim(), body: body.trim(), audience, class_id: classId === WHOLE || !classId ? null : classId, created_by: identity.profile_id,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Announcement posted.'); setComposing(false); setTitle(''); setBody(''); qc.invalidateQueries({ queryKey: ['announcements'] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from('announcements').delete().eq('id', id); if (error) throw error; },
    onSuccess: () => { toast.success('Deleted.'); qc.invalidateQueries({ queryKey: ['announcements'] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = (a: Audience) => setAudience((p) => (p.includes(a) ? p.filter((x) => x !== a) : [...p, a]));

  return (
    <CustomSessionGuard role={role}>
      <DashboardLayout role={role}>
        <PageHeader title="Announcements" subtitle={allowed ? 'Post and read school announcements' : 'News from the school'}
          actions={allowed ? <Button onClick={() => setComposing(true)}><Plus className="w-4 h-4 mr-2" />New announcement</Button> : undefined} />
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : error ? <p className="text-sm text-destructive">{errorMessage(error)}</p>
          : rows.length === 0 ? <p className="text-sm text-muted-foreground">No announcements yet.</p> : (
            <div className="space-y-4 max-w-3xl">
              {rows.map((a) => {
                const mine = a.created_by === identity?.profile_id;
                return (
                  <Card key={a.id}><CardContent className="p-5 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3"><Megaphone className="w-5 h-5 text-primary mt-0.5 shrink-0" /><h3 className="font-semibold text-lg leading-tight">{a.title}</h3></div>
                      {(mine || role === 'admin') && (
                        <Button size="icon" variant="ghost" aria-label="Delete announcement" disabled={remove.isPending}
                          onClick={() => { if (confirm('Delete this announcement?')) remove.mutate(a.id); }}><Trash2 className="w-4 h-4" /></Button>)}
                    </div>
                    <p className="text-sm whitespace-pre-wrap">{a.body}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground pt-1">
                      <span>{a.profiles?.full_name ?? 'School administration'}</span><span>·</span><span>{dateTime(a.created_at)}</span>
                      <Badge variant="secondary">{a.classes?.name ?? 'Whole school'}</Badge>
                      {role !== 'student' && role !== 'parent' && a.audience.map((x) => <Badge key={x} variant="outline">{AUDIENCE_LABEL[x]}</Badge>)}
                    </div>
                  </CardContent></Card>);
              })}
            </div>)}

        <Dialog open={composing} onOpenChange={(o) => !o && !post.isPending && setComposing(false)}>
          <DialogContent className="sm:max-w-xl">
            <DialogHeader><DialogTitle>New announcement</DialogTitle><DialogDescription>Recipients are notified straight away.</DialogDescription></DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2"><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div className="space-y-2"><Label>Message</Label><Textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} /></div>
              <div className="space-y-2"><Label>Send to</Label>
                <div className="flex flex-wrap gap-4">{(allowed ?? []).map((a) => (
                  <label key={a} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={audience.includes(a)} onChange={() => toggle(a)} />{AUDIENCE_LABEL[a]}</label>))}</div></div>
              <div className="space-y-2"><Label>{role === 'teacher' ? 'Class' : 'Class (optional)'}</Label>
                <Select value={classId} onValueChange={setClassId}><SelectTrigger><SelectValue placeholder="Choose class" /></SelectTrigger>
                  <SelectContent>{role !== 'teacher' && <SelectItem value={WHOLE}>Whole school</SelectItem>}{classOptions.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setComposing(false)} disabled={post.isPending}>Cancel</Button>
              <Button onClick={() => post.mutate()} disabled={post.isPending}>{post.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Post</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </DashboardLayout>
    </CustomSessionGuard>
  );
}
