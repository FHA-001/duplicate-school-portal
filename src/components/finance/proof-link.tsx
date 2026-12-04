import { useState } from 'react';
import { Loader2, Paperclip } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabaseClient';

/** Opens a payment proof through a short-lived signed link (the bucket is private). */
export function ProofLink({ path }: { path: string | null }) {
  const [busy, setBusy] = useState(false);
  if (!path) return <span className="text-xs text-muted-foreground">No file</span>;
  const open = async () => {
    setBusy(true);
    const { data, error } = await supabase.storage.from('payment-proofs').createSignedUrl(path, 300);
    setBusy(false);
    if (error || !data?.signedUrl) { toast.error('Could not open the proof file.'); return; }
    window.open(data.signedUrl, '_blank', 'noopener');
  };
  return <Button size="sm" variant="ghost" onClick={open} disabled={busy}>{busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Paperclip className="w-4 h-4 mr-1" />}Proof</Button>;
}
