import { supabase } from '@/lib/supabaseClient';

export type AppRole = 'admin' | 'teacher' | 'accountant' | 'parent' | 'student';

export type Identity = {
  authenticated?: boolean;
  role?: AppRole | null;
  profile_id?: string | null;
  full_name?: string | null;
  email?: string | null;
  is_active?: boolean;
  must_change_password?: boolean;
  error?: string | null;
};

// Users who log in with a username (students) get a generated email on this domain.
// Keep identical to LOGIN_EMAIL_DOMAIN in the Edge Functions.
export const LOGIN_EMAIL_DOMAIN = 'portal.local';

export function identifierToEmail(identifier: string): string {
  const v = identifier.trim().toLowerCase();
  return v.includes('@') ? v : `${v}@${LOGIN_EMAIL_DOMAIN}`;
}

export function roleHome(role: AppRole): string {
  return `/${role}`;
}

export async function fetchIdentity(): Promise<Identity> {
  const { data, error } = await supabase.rpc('get_my_identity');
  if (error) throw new Error(error.message);
  return (data || {}) as Identity;
}

export function friendlyAuthError(message?: string): string {
  const m = (message || '').toLowerCase();
  if (m.includes('invalid login credentials')) return 'Incorrect username/email or password.';
  if (m.includes('email not confirmed')) return 'This account is not confirmed. Contact the school administration.';
  if (m.includes('banned') || m.includes('user is banned')) return 'This account has been deactivated. Contact the school administration.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts. Please wait a few minutes and try again.';
  if (m.includes('fetch') || m.includes('network')) return 'Network problem. Check your internet connection and try again.';
  return message || 'Unable to sign in. Please try again.';
}
