import { FormEvent, useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Eye, EyeOff, Loader2, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SchoolLogo } from '@/components/shared/school-logo';
import { useAuth } from '@/hooks/use-auth';
import { useBranding } from '@/hooks/use-branding';
import { roleHome } from '@/lib/auth';

export default function Login() {
  const [, setLocation] = useLocation();
  const { loading, identity, signIn } = useAuth();
  const branding = useBranding();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already signed in -> go to the right place
  useEffect(() => {
    if (loading || !identity?.role) return;
    setLocation(identity.must_change_password ? '/change-password' : roleHome(identity.role));
  }, [loading, identity, setLocation]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!identifier.trim() || !password) { setError('Enter your username or email, and your password.'); return; }
    setSubmitting(true);
    setError(null);
    const result = await signIn(identifier, password);
    setSubmitting(false);
    if (result.error || !result.identity?.role) { setError(result.error || 'Unable to sign in.'); return; }
    setLocation(result.identity.must_change_password ? '/change-password' : roleHome(result.identity.role));
  }

  return (
    <div className="min-h-[100dvh] grid lg:grid-cols-2 bg-background">
      <div
        className="hidden lg:flex relative flex-col justify-end p-12 text-white bg-gradient-to-br from-navy-700 to-navy-900 bg-cover bg-center"
        style={branding.backgroundUrl ? { backgroundImage: `url(${branding.backgroundUrl})` } : undefined}
      >
        <div className="absolute inset-0 bg-black/45" />
        <div className="relative z-10 max-w-md">
          <h2 className="text-3xl font-heading font-bold leading-tight">{branding.school_name}</h2>
          {branding.motto && <p className="mt-3 text-white/85 text-lg">{branding.motto}</p>}
        </div>
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={onSubmit} className="w-full max-w-sm space-y-6" noValidate>
          <div className="space-y-4 text-center lg:text-left">
            <div className="flex justify-center lg:justify-start"><SchoolLogo size="lg" /></div>
            <div>
              <h1 className="text-2xl font-heading font-bold">Sign in</h1>
              <p className="text-sm text-muted-foreground mt-1">{branding.school_name} portal</p>
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="identifier">Username or email</Label>
            <Input id="identifier" autoComplete="username" autoCapitalize="none" value={identifier}
              onChange={(e) => setIdentifier(e.target.value)} disabled={submitting} placeholder="e.g. adm-2026-0001 or name@email.com" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} disabled={submitting} className="pr-10" />
              <button type="button" onClick={() => setShowPassword((s) => !s)} aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 px-3 text-muted-foreground hover:text-foreground">
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <LogIn className="w-4 h-4 mr-2" />}
            {submitting ? 'Signing in...' : 'Sign in'}
          </Button>

          <p className="text-xs text-center text-muted-foreground">
            Forgot your password? Please contact the school administration to have it reset.
          </p>
        </form>
      </div>
    </div>
  );
}
