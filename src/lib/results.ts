import type { Band } from '@/hooks/use-school-data';

export type SheetStatus = 'draft' | 'submitted' | 'rejected' | 'approved' | 'published' | 'reopened';

export const STATUS_LABEL: Record<SheetStatus, string> = {
  draft: 'Draft', submitted: 'Submitted for review', rejected: 'Rejected - needs correction', approved: 'Approved', published: 'Published', reopened: 'Reopened for correction',
};
export const STATUS_SHORT: Record<SheetStatus, string> = {
  draft: 'Draft', submitted: 'Submitted', rejected: 'Rejected', approved: 'Approved', published: 'Published', reopened: 'Reopened',
};
export const STATUS_TONE: Record<SheetStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200',
  submitted: 'bg-blue-50 text-blue-800 border-blue-300 dark:bg-blue-950 dark:text-blue-200',
  rejected: 'bg-red-50 text-red-800 border-red-300 dark:bg-red-950 dark:text-red-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200',
  published: 'bg-green-100 text-green-900 border-green-400 dark:bg-green-950 dark:text-green-200',
  reopened: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-200',
};
export const EDITABLE: SheetStatus[] = ['draft', 'rejected', 'reopened'];

/** Highest band whose minimum is <= total. Display only: the database remains the source of truth. */
export function gradeFor(total: number, bands: Band[]): Band | null {
  return [...bands].sort((a, b) => b.min_score - a.min_score).find((b) => b.min_score <= total) ?? null;
}

export const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ''));
export const dateTime = (v?: string | null) => (v ? new Date(v).toLocaleString() : '-');
