import { ReactNode, useEffect } from 'react';
import { useLocation } from 'wouter';
import { toast } from 'sonner';
import { LoadingScreen } from './loading-screen';
import { useAuth } from '@/hooks/use-auth';
import { AppRole, roleHome } from '@/lib/auth';

/** Single access guard for every logged-in page. Server-side RLS is the real protection; this controls navigation. */
export function RequireRole({ roles, children }: { roles: AppRole[]; children: ReactNode }) {
  const { loading, session, identity, signOut } = useAuth();
  const [location, setLocation] = useLocation();

  const noProfile = !loading && !!session && !identity;
  const wrongRole = !!identity?.role && !roles.includes(identity.role);
  const mustChange = !!identity?.must_change_password;

  useEffect(() => {
    if (loading) return;
    if (!session) { setLocation('/login'); return; }
    if (noProfile) {
      toast.error('Your account is not active or has no portal profile.');
      void signOut().then(() => setLocation('/login'));
      return;
    }
    if (mustChange && location !== '/change-password') { setLocation('/change-password'); return; }
    if (wrongRole && identity?.role) setLocation(roleHome(identity.role));
  }, [loading, session, noProfile, mustChange, wrongRole, identity?.role, location, setLocation, signOut]);

  if (loading || !session || !identity || mustChange || wrongRole) return <LoadingScreen />;
  return <>{children}</>;
}

// Backwards-compatible wrapper used by older pages
export function ProtectedRoute({ children, requiredRole = 'admin' }: { children: ReactNode; requiredRole?: AppRole }) {
  return <RequireRole roles={[requiredRole]}>{children}</RequireRole>;
}
