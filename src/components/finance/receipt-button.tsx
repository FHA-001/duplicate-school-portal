import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { downloadReceipt } from '@/lib/receipt-pdf';
import { errorMessage } from '@/lib/edge';

export function ReceiptButton({ paymentId }: { paymentId: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button size="sm" variant="ghost" disabled={busy} onClick={async () => { setBusy(true); try { await downloadReceipt(paymentId); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); } }}>
      {busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Download className="w-4 h-4 mr-1" />}Receipt
    </Button>
  );
}
