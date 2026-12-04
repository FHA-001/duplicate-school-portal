import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, ArchiveRestore, Loader2, Pencil, Plus } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { ClassRow, useClasses, useLevels, useTeacherOptions } from '@/hooks/use-school-data';

const NONE = '__none__';

export default function AdminClasses() {
  const qc = useQueryClient();
  const { data: classes = [], isLoading, error } = useClasses();
  const { data: levels = [] } = useLevels();
  const { data: teachers = [] } = useTeacherOptions();
  const [editing, setEditing] = useState<Partial<ClassRow> | null>(null);

  const save = useMutation({
    mutationFn: async (c: Partial<ClassRow>) => {
      const name = (c.name ?? '').trim();
      if (!name) throw new Error('Class name is required.');
      if (!c.level_id) throw new Error('Choose the level (Nursery, Primary, JSS or SSS).');
      const row = { name, level_id: c.level_id, class_teacher_id: c.class_teacher_id || null };
      const { error } = c.id ? await supabase.from('classes').update(row).eq('id', c.id) : await supabase.from('classes').insert(row);
      if (error) throw new Error(error.code === '23505' ? 'A class with this name already exists.' : error.message);
    },
    onSuccess: () => { toast.success('Class saved.'); setEditing(null); qc.invalidateQueries({ queryKey: ['classes'] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = useMutation({
    mutationFn: async (c: ClassRow) => { const { error } = await supabase.from('classes').update({ is_active: !c.is_active }).eq('id', c.id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['classes'] }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Classes" subtitle="Create classes, choose their level and class teacher"
          actions={<Button onClick={() => setEditing({ name: '', level_id: levels[0]?.id, class_teacher_id: null })}><Plus className="w-4 h-4 mr-2" />Add class</Button>} />
        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
            : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : classes.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No classes yet. Click “Add class” to create the first one.</p>
            : (
              <Table>
                <TableHeader><TableRow><TableHead>Class</TableHead><TableHead>Level</TableHead><TableHead>Class teacher</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                <TableBody>
                  {classes.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium">{c.name}</TableCell>
                      <TableCell>{c.levels?.name ?? '-'}</TableCell>
                      <TableCell>{c.class_teacher?.profiles?.full_name ?? <span className="text-muted-foreground">Not assigned</span>}</TableCell>
                      <TableCell><Badge variant={c.is_active ? 'default' : 'secondary'}>{c.is_active ? 'Active' : 'Archived'}</Badge></TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(c)}><Pencil className="w-4 h-4 mr-1" />Edit</Button>
                        <Button size="sm" variant="ghost" onClick={() => toggle.mutate(c)} disabled={toggle.isPending}>
                          {c.is_active ? <><Archive className="w-4 h-4 mr-1" />Archive</> : <><ArchiveRestore className="w-4 h-4 mr-1" />Restore</>}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
        </CardContent></Card>

        <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editing?.id ? 'Edit class' : 'Add class'}</DialogTitle></DialogHeader>
            {editing && (
              <div className="space-y-4">
                <div className="space-y-2"><Label>Class name</Label><Input value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. JSS 1A" /></div>
                <div className="space-y-2"><Label>Level</Label>
                  <Select value={editing.level_id ?? ''} onValueChange={(v) => setEditing({ ...editing, level_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Choose level" /></SelectTrigger>
                    <SelectContent>{levels.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2"><Label>Class teacher (optional)</Label>
                  <Select value={editing.class_teacher_id ?? NONE} onValueChange={(v) => setEditing({ ...editing, class_teacher_id: v === NONE ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={NONE}>None</SelectItem>{teachers.map((t) => <SelectItem key={t.id} value={t.id}>{t.full_name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button onClick={() => editing && save.mutate(editing)} disabled={save.isPending}>{save.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
