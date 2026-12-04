import { createClient } from '@supabase/supabase-js';

// Browser key = Supabase *publishable* key (sb_publishable_...). The legacy anon key also works.
// NEVER put a secret / service_role key in frontend code or .env.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY must be set. See .env.example.',
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey);
