import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { callFunction, errorMessage } from '@/lib/edge';
import { getLGAsForState, getStateNames } from '@/lib/nigeria-states';
import type { TempCredentials } from '@/components/shared/temp-password-dialog';

export type StudentDraft = {
  full_name: string; class_id: string; admission_number: string; gender: string; date_of_birth: string;
  address: string; state_of_origin: string; lga_of_origin: string; weight: string; height: string; phone: string;
};
export const emptyStudent = (class_id = ''): StudentDraft => ({
  full_name: '', class_id, admission_number: '', gender: '', date_of_birth: '', address: '', state_of_origin: '', lga_of_origin: '', weight: '', height: '', phone: '',
});

export function validateStudent(d: StudentDraft, requireClass = true): string | null {
  if (d.full_name.trim().length < 2) return 'Enter the student’s full name.';
  if (requireClass && !d.class_id) return 'Choose a class.';
  if (d.date_of_birth && new Date(d.date_of_birth) > new Date()) return 'Date of birth cannot be in the future.';
  for (const [label, v] of [['Weight', d.weight], ['Height', d.height]] as const) {
    if (v !== '' && !(Number(v) > 0)) return `${label} must be a positive number.`;
  }
  return null;
}

type FieldsProps = { value: StudentDraft; onChange: (v: StudentDraft) => void; classes: { id: string; name: string }[]; showAdmission?: boolean; disabled?: boolean };

export function StudentFields({ value, onChange, classes, showAdmission = true, disabled }: FieldsProps) {
  const set = (patch: Partial<StudentDraft>) => onChange({ ...value, ...patch });
  const lgas = value.state_of_origin ? getLGAsForState(value.state_of_origin) : [];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2 sm:col-span-2"><Label>Full name *</Label><Input value={value.full_name} disabled={disabled} onChange={(e) => set({ full_name: e.target.value })} /></div>
      <div className="space-y-2"><Label>Class *</Label>
        <Select value={value.class_id} onValueChange={(v) => set({ class_id: v })} disabled={disabled}>
          <SelectTrigger><SelectValue placeholder="Choose class" /></SelectTrigger>
          <SelectContent>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {showAdmission && (
        <div className="space-y-2"><Label>Admission number</Label>
          <Input value={value.admission_number} disabled={disabled} placeholder="Leave blank to auto-generate" onChange={(e) => set({ admission_number: e.target.value })} /></div>
      )}
      <div className="space-y-2"><Label>Gender</Label>
        <Select value={value.gender} onValueChange={(v) => set({ gender: v })} disabled={disabled}>
          <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
          <SelectContent><SelectItem value="male">Male</SelectItem><SelectItem value="female">Female</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="space-y-2"><Label>Date of birth</Label><Input type="date" value={value.date_of_birth} disabled={disabled} onChange={(e) => set({ date_of_birth: e.target.value })} /></div>
      <div className="space-y-2"><Label>State of origin</Label>
        <Select value={value.state_of_origin} onValueChange={(v) => set({ state_of_origin: v, lga_of_origin: '' })} disabled={disabled}>
          <SelectTrigger><SelectValue placeholder="Select state" /></SelectTrigger>
          <SelectContent>{getStateNames().map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-2"><Label>LGA of origin</Label>
        <Select value={value.lga_of_origin} onValueChange={(v) => set({ lga_of_origin: v })} disabled={disabled || !value.state_of_origin}>
          <SelectTrigger><SelectValue placeholder={value.state_of_origin ? 'Select LGA' : 'Choose state first'} /></SelectTrigger>
          <SelectContent>{lgas.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-2"><Label>Weight (kg)</Label><Input type="number" min={0} step="0.1" value={value.weight} disabled={disabled} onChange={(e) => set({ weight: e.target.value })} /></div>
      <div className="space-y-2"><Label>Height (cm)</Label><Input type="number" min={0} step="0.1" value={value.height} disabled={disabled} onChange={(e) => set({ height: e.target.value })} /></div>
      <div className="space-y-2 sm:col-span-2"><Label>Address</Label><Input value={value.address} disabled={disabled} onChange={(e) => set({ address: e.target.value })} /></div>
    </div>
  );
}

/** Creates a student through the create-user Edge Function (admin, teacher for own classes, or accountant). */
export function AddStudentDialog({ open, classes, defaultClassId = '', onClose, onCreated }: {
  open: boolean; classes: { id: string; name: string }[]; defaultClassId?: string; onClose: () => void; onCreated: (c: TempCredentials) => void;
}) {
  const [draft, setDraft] = useState<StudentDraft>(emptyStudent(defaultClassId));
  const create = useMutation({
    mutationFn: async () => {
      const problem = validateStudent(draft);
      if (problem) throw new Error(problem);
      return callFunction<{ id: string; username: string | null; email: string; temporary_password: string; admission_number: string }>('create-user', {
        role: 'student', full_name: draft.full_name.trim(),
        student: {
          class_id: draft.class_id, admission_number: draft.admission_number.trim() || undefined, gender: draft.gender || undefined,
          date_of_birth: draft.date_of_birth || undefined, address: draft.address, state_of_origin: draft.state_of_origin,
          lga_of_origin: draft.lga_of_origin, weight: draft.weight, height: draft.height,
        },
      });
    },
    onSuccess: (r) => {
      toast.success('Student created.');
      onCreated({ name: draft.full_name.trim(), login: r.username || r.email, password: r.temporary_password, note: 'Student account created' });
      setDraft(emptyStudent(defaultClassId));
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !create.isPending && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Add student</DialogTitle>
          <DialogDescription>A unique temporary password is generated for the student. You will see it once after saving.</DialogDescription></DialogHeader>
        <StudentFields value={draft} onChange={setDraft} classes={classes} disabled={create.isPending} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={create.isPending}>Cancel</Button>
          <Button onClick={() => create.mutate()} disabled={create.isPending}>{create.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Create student</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
