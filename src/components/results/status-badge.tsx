import { STATUS_SHORT, STATUS_TONE, SheetStatus } from '@/lib/results';

export function SheetStatusBadge({ status }: { status: SheetStatus }) {
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_TONE[status]}`}>{STATUS_SHORT[status]}</span>;
}
