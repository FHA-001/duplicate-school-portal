import { useState } from 'react';
import { FileDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { downloadReportCard } from '@/lib/report-card';
import { errorMessage } from '@/lib/edge';

export function ReportCardButton({ studentId, termId, disabled }: { studentId: string; termId: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button variant="outline" disabled={busy || disabled || !termId} onClick={async () => { setBusy(true); try { await downloadReportCard(studentId, termId); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); } }}>
      {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileDown className="w-4 h-4 mr-2" />}Download report card (PDF)
    </Button>
  );
}
