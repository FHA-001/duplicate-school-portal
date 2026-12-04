import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';
import { fetchIdentity, friendlyAuthError, identifierToEmail, Identity } from '@/lib/auth';

type SignInResult = { identity?: Identity; error?: string };

type AuthContextValue = {
  loading: boolean;
  session: Session | null;
  identity: Identity | null;
  signIn: (identifier: string, password: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
  refreshIdentity: () => Promise<Identity | null>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const INACTIVE_MESSAGE = 'This account has been deactivated. Please contact the school administration.';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const mounted = useRef(true);

  const loadIdentity = useCallback(async (): Promise<Identity | null> => {
    try {
      const id = await fetchIdentity();
      if (!mounted.current) return null;
      const usable = id && id.role && id.is_active !== false && !id.error ? id : null;
      setIdentity(usable);
      return usable;
    } catch {
      if (mounted.current) setIdentity(null);
      return null;
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!mounted.current) return;
      setSession(data.session);
      if (data.session) await loadIdentity();
      if (mounted.current) setLoading(false);
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'SIGNED_OUT') {
        setIdentity(null);
        queryClient.clear();
      } else if (next && (event === 'SIGNED_IN' || event === 'USER_UPDATED')) {
        // defer: never await supabase calls directly inside this callback
        setTimeout(() => { void loadIdentity(); }, 0);
      }
    });
    return () => {
      mounted.current = false;
      sub.subscription.unsubscribe();
    };
  }, [loadIdentity, queryClient]);

  const signIn = useCallback(async (identifier: string, password: string): Promise<SignInResult> => {
    await supabase.auth.signOut();
    queryClient.clear();
    const { error } = await supabase.auth.signInWithPassword({ email: identifierToEmail(identifier), password });
    if (error) return { error: friendlyAuthError(error.message) };
    let id: Identity;
    try {
      id = await fetchIdentity();
    } catch (e: any) {
      await supabase.auth.signOut();
      return { error: e?.message || 'Unable to load your account.' };
    }
    if (id.is_active === false) { await supabase.auth.signOut(); return { error: INACTIVE_MESSAGE }; }
    if (id.error || !id.role) {
      await supabase.auth.signOut();
      return { error: 'This login has no portal profile. Contact the school administration.' };
    }
    setIdentity(id);
    return { identity: id };
  }, [queryClient]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    setIdentity(null);
    setSession(null);
  }, [queryClient]);

  const value = useMemo(
    () => ({ loading, session, identity, signIn, signOut, refreshIdentity: loadIdentity }),
    [loading, session, identity, signIn, signOut, loadIdentity],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
