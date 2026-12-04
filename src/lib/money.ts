export const naira = (n: number | string | null | undefined) =>
  '₦' + Number(n ?? 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const PAYMENT_METHODS = ['Bank transfer', 'Cash deposit at bank', 'POS', 'Cheque', 'Other'] as const;
export const PROOF_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
export const MAX_PROOF_BYTES = 10 * 1024 * 1024;
