export function PaymentStatusBadge({ status }: { status: 'pending' | 'approved' | 'rejected' }) {
  const tone = status === 'approved' ? 'bg-green-100 text-green-900 border-green-400' : status === 'rejected' ? 'bg-red-50 text-red-800 border-red-300' : 'bg-amber-50 text-amber-800 border-amber-300';
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${tone}`}>{status}</span>;
}
