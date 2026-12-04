// Edge Function: reset-password   (admin only)
// Sets a NEW unique random temporary password, returns it once to the admin, and forces a change at next login.
// Deploy with "Verify JWT" OFF; this function verifies the caller itself.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });


// ---- server-side key + caller verification (shared pattern in all three functions) ----
// Candidate privileged keys, in order: custom secret APP_SECRET_KEY, the platform's SUPABASE_SECRET_KEYS, then the legacy service role key.
// The first one that can actually read the profiles table (i.e. bypasses RLS) is used.
function candidateKeys(): { name: string; key: string }[] {
  const out: { name: string; key: string }[] = [];
  const custom = Deno.env.get('APP_SECRET_KEY');
  if (custom) out.push({ name: 'APP_SECRET_KEY', key: custom });
  try {
    const parsed = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    for (const [k, v] of Object.entries(parsed ?? {})) if (typeof v === 'string') out.push({ name: `SUPABASE_SECRET_KEYS.${k}`, key: v });
  } catch { /* ignore */ }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) out.push({ name: 'SUPABASE_SERVICE_ROLE_KEY', key: legacy });
  return out.filter((c, i, a) => a.findIndex((x) => x.key === c.key) === i);
}
let cachedAdmin: SupabaseClient | null = null;
let lastAttempts: string[] = [];
async function getAdmin(): Promise<SupabaseClient | null> {
  if (cachedAdmin) return cachedAdmin;
  const candidates = candidateKeys();
  lastAttempts = candidates.length ? [] : ['no secret key is available to the function'];
  for (const { name, key } of candidates) {
    const client = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await client.from('profiles').select('id').limit(1);
    if (!error && data && data.length > 0) { cachedAdmin = client; return client; }
    lastAttempts.push(`${name}: ${error ? error.message : 'connected but sees 0 profiles (key is not bypassing row-level security)'}`);
  }
  return null;
}
type Me = { id: string; role: string; is_active: boolean };
type AuthResult = { ok: true; admin: SupabaseClient; me: Me } | { ok: false; response: Response };
async function authenticate(req: Request): Promise<AuthResult> {
  const fail = (status: number, error: string, reason: string): AuthResult => ({ ok: false, response: json({ error, reason }, status) });
  const admin = await getAdmin();
  if (!admin) {
    console.error('No working secret key:', lastAttempts.join(' | '));
    return { ok: false, response: json({ error: 'The server could not use its secret key to read the database. Detail: ' + lastAttempts.join(' | '), reason: 'server_key' }, 500) };
  }
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return fail(401, 'Not signed in. Sign in again and retry.', 'no_token');
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) { console.error('getUser failed:', error?.message); return fail(401, 'Your session is not valid. Sign out, sign in again, and retry.', 'invalid_session'); }
  const { data: me } = await admin.from('profiles').select('id, role, is_active').eq('id', data.user.id).maybeSingle();
  if (!me) return fail(403, 'No portal profile exists for this login.', 'no_profile');
  if (!me.is_active) return fail(403, 'This account is disabled.', 'inactive');
  return { ok: true, admin, me: me as Me };
}


const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Unique random temporary password (no look-alike characters), via the platform's secure random generator.
function tempPassword(len = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const limit = 256 - (256 % chars.length);
  for (;;) {
    let out = '';
    while (out.length < len) {
      const buf = new Uint8Array(len * 2);
      crypto.getRandomValues(buf);
      for (const n of buf) { if (n < limit && out.length < len) out += chars[n % chars.length]; }
    }
    if (/[A-Z]/.test(out) && /[a-z]/.test(out) && /\d/.test(out)) return out;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const auth = await authenticate(req);
  if (!auth.ok) return auth.response;
  const { admin, me } = auth;
  if (me.role !== 'admin') return json({ error: 'Admins only.', reason: 'not_admin' }, 403);

  let b: any;
  try { b = await req.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }
  const userId = String(b.user_id ?? '');
  if (!UUID.test(userId)) return json({ error: 'Invalid user.' }, 400);
  if (userId === me.id) return json({ error: 'Use "Change password" for your own account.' }, 400);

  const password = tempPassword(); // unique per reset; returned ONCE to the admin, never stored

  const { data: target } = await admin.from('profiles').select('id, full_name').eq('id', userId).maybeSingle();
  if (!target) return json({ error: 'User not found.' }, 404);

  const { error } = await admin.auth.admin.updateUserById(userId, { password });
  if (error) return json({ error: error.message }, 400);
  const { error: pErr } = await admin.from('profiles').update({ must_change_password: true }).eq('id', userId);
  if (pErr) return json({ error: pErr.message }, 500);

  await admin.from('audit_log').insert({ actor_id: me.id, action: 'reset_password', entity: 'profiles', entity_id: userId });
  return json({ ok: true, full_name: target.full_name, temporary_password: password });
});
