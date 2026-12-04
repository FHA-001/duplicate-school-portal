import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { MAX_PROOF_BYTES, PAYMENT_METHODS, PROOF_TYPES } from '@/lib/money';
import { termLabel, useTerms } from '@/hooks/use-school-data';
import { useAuth } from '@/hooks/use-auth';
import type { Child } from '@/hooks/use-my-children';

const today = () => new Date().toISOString().slice(0, 10);

export function SubmitPaymentDialog({ open, children, defaultChildId, defaultTermId, onClose }: {
  open: boolean; children: Child[]; defaultChildId?: string; defaultTermId?: string; onClose: () => void;
}) {
  const qc = useQueryClient();
  const { identity } = useAuth();
  const { data: terms = [] } = useTerms();
  const [studentId, setStudentId] = useState(defaultChildId ?? '');
  const [termId, setTermId] = useState(defaultTermId ?? '');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [bank, setBank] = useState('');
  const [reference, setReference] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const effStudent = studentId || defaultChildId || (children.length === 1 ? children[0].id : '');
  const effTerm = termId || defaultTermId || (terms.find((t) => t.is_current) ?? terms[0])?.id || '';

  const submit = useMutation({
    mutationFn: async () => {
      if (!effStudent) throw new Error('Choose the child this payment is for.');
      if (!effTerm) throw new Error('Choose the term.');
      const amt = Number(amount);
      if (!(amt > 0)) throw new Error('Enter the amount paid.');
      if (!date || date > today()) throw new Error('The payment date cannot be in the future.');
      if (!file) throw new Error('Attach the proof of payment (photo or PDF of the receipt/teller).');
      if (!PROOF_TYPES.includes(file.type)) throw new Error('The proof must be a JPG, PNG or PDF file.');
      if (file.size > MAX_PROOF_BYTES) throw new Error('The proof file must be 10 MB or smaller.');
      const uid = identity?.profile_id;
      if (!uid) throw new Error('Please sign in again.');
      const ext = file.type === 'application/pdf' ? 'pdf' : file.type === 'image/png' ? 'png' : 'jpg';
      const path = `${uid}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from('payment-proofs').upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) throw up.error;
      const { error } = await supabase.rpc('create_payment_submission', {
        p_student: effStudent, p_term: effTerm, p_amount: amt, p_payment_date: date,
        p_reference: reference, p_method: method, p_bank_name: bank, p_proof_path: path,
      });
      if (error) { await supabase.storage.from('payment-proofs').remove([path]); throw error; }
    },
    onSuccess: () => {
      toast.success('Payment submitted. The accountant will review it.');
      ['payment_submissions', 'fee_overview', 'child_fee_summary'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      setAmount(''); setReference(''); setBank(''); setFile(null);
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !submit.isPending && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Submit payment proof</DialogTitle>
          <DialogDescription>After paying into the school account, upload your receipt or teller here. The accountant will confirm it and issue a receipt number.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label>Child *</Label>
            <Select value={effStudent} onValueChange={setStudentId}><SelectTrigger><SelectValue placeholder="Choose child" /></SelectTrigger>
              <SelectContent>{children.map((c) => <SelectItem key={c.id} value={c.id}>{c.profiles?.full_name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label>Term *</Label>
            <Select value={effTerm} onValueChange={setTermId}><SelectTrigger><SelectValue placeholder="Choose term" /></SelectTrigger>
              <SelectContent>{terms.map((t) => <SelectItem key={t.id} value={t.id}>{termLabel(t)}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label>Amount paid (₦) *</Label><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="space-y-2"><Label>Date paid *</Label><Input type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-2"><Label>Payment method *</Label>
            <Select value={method} onValueChange={setMethod}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label>Bank paid from / into</Label><Input value={bank} onChange={(e) => setBank(e.target.value)} /></div>
          <div className="space-y-2 sm:col-span-2"><Label>Reference / teller number</Label><Input value={reference} onChange={(e) => setReference(e.target.value)} /></div>
          <div className="space-y-2 sm:col-span-2"><Label>Proof of payment * (JPG, PNG or PDF, up to 10 MB)</Label>
            <Input type="file" accept={PROOF_TYPES.join(',')} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submit.isPending}>Cancel</Button>
          <Button onClick={() => submit.mutate()} disabled={submit.isPending}>{submit.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Submit payment</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
