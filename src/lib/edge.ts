import { supabase } from '@/lib/supabaseClient';

/** Calls a Supabase Edge Function as the signed-in user and returns a readable error message on failure. */
export async function callFunction<T = any>(name: string, body: Record<string, unknown>): Promise<T> {
  // Send the signed-in user's own access token explicitly (never the publishable key)
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error('You are not signed in. Please sign in again.');
  const { data, error } = await supabase.functions.invoke(name, { body, headers: { Authorization: `Bearer ${token}` } });
  if (error) {
    let message = error.message || 'Request failed';
    try {
      const res = (error as any).context;
      if (res && typeof res.json === 'function') {
        const j = await res.json();
        if (j?.error) message = j.reason ? `${j.error} (${j.reason})` : j.error;
      }
    } catch { /* keep generic message */ }
    if (/not found|404|failed to send/i.test(message)) message = 'The server function is not available yet. Ask the developer to deploy it.';
    throw new Error(message);
  }
  if ((data as any)?.error) throw new Error((data as any).error);
  return data as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : (e as any)?.message || 'Something went wrong');
