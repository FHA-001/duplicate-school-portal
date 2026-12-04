// Edge Function: create-user
// Who may call it:  admin  -> any role
//                   teacher -> students only, only into a class they teach (or are class teacher of)
//                   accountant -> students only
// Passwords: a unique random temporary password is generated for every account and returned once; the user must change it at first login.
// Deploy with "Verify JWT" OFF (the new API keys are not JWTs); this function verifies the caller itself.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const LOGIN_EMAIL_DOMAIN = 'portal.local'; // must match src/lib/auth.ts
const ROLES = ['admin', 'teacher', 'accountant', 'parent', 'student'] as const;
type Role = (typeof ROLES)[number];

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
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const slugUser = (v: string) => v.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');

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

  let b: any;
  try { b = await req.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }

  const role = b.role as Role;
  if (!ROLES.includes(role)) return json({ error: 'Invalid role' }, 400);

  // ---- authorisation -------------------------------------------------------
  if (me.role !== 'admin') {
    if (!['teacher', 'accountant'].includes(me.role) || role !== 'student') {
      return json({ error: 'You are not allowed to create this type of account.' }, 403);
    }
  }
  const student = (b.student ?? {}) as Record<string, any>;
  if (role === 'student' && me.role === 'teacher') {
    const classId = str(student.class_id, 40);
    if (!UUID.test(classId)) return json({ error: 'Choose a class for the student.' }, 400);
    const [{ data: cs }, { data: cl }] = await Promise.all([
      admin.from('class_subjects').select('id').eq('class_id', classId).eq('teacher_id', me.id).eq('is_active', true).limit(1),
      admin.from('classes').select('id').eq('id', classId).eq('class_teacher_id', me.id).limit(1),
    ]);
    if (!(cs && cs.length) && !(cl && cl.length)) return json({ error: 'You can only add students to classes you teach.' }, 403);
  }

  // ---- input validation ----------------------------------------------------
  const fullName = str(b.full_name, 120);
  if (fullName.length < 2) return json({ error: 'Full name is required.' }, 400);
  const phone = str(b.phone, 30) || null;
  const password = tempPassword(); // unique per account; returned ONCE to the caller, never stored

  let admissionNumber: string | null = null;
  let username = slugUser(str(b.username, 60));
  let email = str(b.email, 200).toLowerCase();
  if (role === 'student') {
    admissionNumber = str(student.admission_number, 40) || null;
    if (!admissionNumber) {
      const { data, error } = await admin.rpc('generate_admission_number');
      if (error || !data) return json({ error: 'Could not generate admission number.' }, 500);
      admissionNumber = data as string;
    }
    if (!username) username = slugUser(admissionNumber);
    if (student.class_id && !UUID.test(String(student.class_id))) return json({ error: 'Invalid class.' }, 400);
    if (student.gender && !['male', 'female'].includes(String(student.gender))) return json({ error: 'Invalid gender.' }, 400);
  }
  if (!email) {
    if (!username) return json({ error: 'Provide an email address or a username.' }, 400);
    email = `${username}@${LOGIN_EMAIL_DOMAIN}`;
  } else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return json({ error: 'Invalid email address.' }, 400);
  }

  // ---- create (auth user, then rows; roll back the auth user on any failure) -----
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: fullName },
  });
  if (authErr || !created.user) {
    const dup = /already|registered|exists/i.test(authErr?.message ?? '');
    return json({ error: dup ? 'An account with this username/email already exists.' : (authErr?.message ?? 'Could not create account.') }, dup ? 409 : 400);
  }
  const id = created.user.id;
  const rollback = async (msg: string, status = 400) => { await admin.auth.admin.deleteUser(id); return json({ error: msg }, status); };

  const { error: pErr } = await admin.from('profiles').insert({
    id, role, full_name: fullName, username: username || null, email, phone, is_active: true, must_change_password: true,
  });
  if (pErr) return rollback(pErr.code === '23505' ? 'That username is already taken.' : pErr.message, pErr.code === '23505' ? 409 : 400);

  let roleErr: { message: string; code?: string } | null = null;
  if (role === 'admin') roleErr = (await admin.from('admins').insert({ id, title: str(b.title, 80) || null })).error;
  if (role === 'teacher') roleErr = (await admin.from('teachers').insert({ id, staff_no: str(b.staff_no, 40) || null })).error;
  if (role === 'accountant') roleErr = (await admin.from('accountants').insert({ id, staff_no: str(b.staff_no, 40) || null })).error;
  if (role === 'parent') {
    const parent = (b.parent ?? {}) as Record<string, any>;
    roleErr = (await admin.from('parents').insert({ id, address: str(parent.address, 300) || null, occupation: str(parent.occupation, 100) || null })).error;
    const ids = Array.isArray(parent.student_ids) ? parent.student_ids.filter((x: unknown) => typeof x === 'string' && UUID.test(x)) : [];
    if (!roleErr && ids.length) {
      roleErr = (await admin.from('parent_students').insert(ids.map((sid: string) => ({ parent_id: id, student_id: sid, relationship: str(parent.relationship, 40) || null })))).error;
    }
  }
  if (role === 'student') {
    const num = (v: unknown) => (v === '' || v == null ? null : Number(v));
    roleErr = (await admin.from('students').insert({
      id, admission_number: admissionNumber, class_id: student.class_id || null,
      date_of_birth: str(student.date_of_birth, 10) || null, gender: student.gender || null,
      address: str(student.address, 300) || null, state_of_origin: str(student.state_of_origin, 60) || null,
      lga_of_origin: str(student.lga_of_origin, 80) || null, weight: num(student.weight), height: num(student.height),
    })).error;
  }
  if (roleErr) return rollback(roleErr.code === '23505' ? 'Admission number or staff number already exists.' : roleErr.message, roleErr.code === '23505' ? 409 : 400);

  await admin.from('audit_log').insert({ actor_id: me.id, action: 'create_user', entity: 'profiles', entity_id: id, details: { role, by_role: me.role } });
  return json({ id, role, username: username || null, email, admission_number: admissionNumber, temporary_password: password }, 201);
});
