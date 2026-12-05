import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileText, Loader2, Plus, Trash2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { CustomSessionGuard } from '@/components/shared/custom-session-guard';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { dateTime } from '@/lib/results';
import { AppRole } from '@/lib/auth';
import { useAuth } from '@/hooks/use-auth';

type Row = { id: string; title: string; description: string | null; pdf_path: string; created_at: string };
const MAX = 10 * 1024 * 1024;

export function NewslettersPage({ role }: { role: AppRole }) {
  const qc = useQueryClient();
  const { identity } = useAuth();
  const isAdmin = role === 'admin';
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ['newsletters'],
    queryFn: async () => {
      const { data, error } = await supabase.from('newsletters').select('id, title, description, pdf_path, created_at').order('created_at', { ascending: false });
      if (error) throw error; return (data ?? []) as Row[];
    },
  });

  const open = async (r: Row) => {
    setOpening(r.id);
    const { data, error } = await supabase.storage.from('newsletters').createSignedUrl(r.pdf_path, 300);
    setOpening(null);
    if (error || !data?.signedUrl) { toast.error('Could not open the newsletter.'); return; }
    window.open(data.signedUrl, '_blank', 'noopener');
  };

  const upload = useMutation({
    mutationFn: async () => {
      if (!identity?.profile_id) throw new Error('Please sign in again.');
      if (title.trim().length < 3) throw new Error('Enter a title.');
      if (!file) throw new Error('Choose the PDF file.');
      if (file.type !== 'application/pdf') throw new Error('Only PDF files are allowed.');
      if (file.size > MAX) throw new Error('The PDF must be 10 MB or smaller.');
      const path = `${crypto.randomUUID()}.pdf`;
      const up = await supabase.storage.from('newsletters').upload(path, file, { contentType: 'application/pdf', upsert: false });
      if (up.error) throw up.error;
      const { error } = await supabase.from('newsletters').insert({ title: title.trim(), description: description.trim() || null, pdf_path: path, created_by: identity.profile_id });
      if (error) { await supabase.storage.from('newsletters').remove([path]); throw error; }
    },
    onSuccess: () => { toast.success('Newsletter published.'); setAdding(false); setTitle(''); setDescription(''); setFile(null); qc.invalidateQueries({ queryKey: ['newsletters'] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: async (r: Row) => {
      const { error } = await supabase.from('newsletters').delete().eq('id', r.id); if (error) throw error;
      await supabase.storage.from('newsletters').remove([r.pdf_path]);
    },
    onSuccess: () => { toast.success('Deleted.'); qc.invalidateQueries({ queryKey: ['newsletters'] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <CustomSessionGuard role={role}>
      <DashboardLayout role={role}>
        <PageHeader title="Newsletters" subtitle={isAdmin ? 'Publish school newsletters (PDF)' : 'School newsletters'}
          actions={isAdmin ? <Button onClick={() => setAdding(true)}><Plus className="w-4 h-4 mr-2" />Upload newsletter</Button> : undefined} />
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : error ? <p className="text-sm text-destructive">{errorMessage(error)}</p>
          : rows.length === 0 ? <p className="text-sm text-muted-foreground">No newsletters yet.</p> : (
            <div className="grid gap-4 md:grid-cols-2 max-w-4xl">
              {rows.map((r) => (
                <Card key={r.id}><CardContent className="p-5 space-y-3">
                  <div className="flex items-start gap-3"><FileText className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                    <div><div className="font-semibold">{r.title}</div><div className="text-xs text-muted-foreground">{dateTime(r.created_at)}</div></div></div>
                  {r.description && <p className="text-sm">{r.description}</p>}
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => open(r)} disabled={opening === r.id}>{opening === r.id && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Open PDF</Button>
                    {isAdmin && <Button size="sm" variant="outline" disabled={remove.isPending} onClick={() => { if (confirm('Delete this newsletter?')) remove.mutate(r); }}><Trash2 className="w-4 h-4 mr-2" />Delete</Button>}
                  </div>
                </CardContent></Card>))}
            </div>)}

        <Dialog open={adding} onOpenChange={(o) => !o && !upload.isPending && setAdding(false)}>
          <DialogContent><DialogHeader><DialogTitle>Upload newsletter</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2"><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div className="space-y-2"><Label>Short description (optional)</Label><Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
              <div className="space-y-2"><Label>PDF file (up to 10 MB)</Label><Input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setAdding(false)} disabled={upload.isPending}>Cancel</Button>
              <Button onClick={() => upload.mutate()} disabled={upload.isPending}>{upload.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Publish</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </DashboardLayout>
    </CustomSessionGuard>
  );
}
