import { ReactNode } from 'react';
import { RequireRole } from './protected-route';
import { AppRole } from '@/lib/auth';

// Backwards-compatible wrapper: all roles (including students) now use Supabase Auth.
export function CustomSessionGuard({ role, children }: { role: AppRole; children: ReactNode }) {
  return <RequireRole roles={[role]}>{children}</RequireRole>;
}
