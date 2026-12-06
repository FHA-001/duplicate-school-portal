import { FormEvent, useState } from 'react';
import { Redirect, useLocation } from 'wouter';
import { CheckCircle2, Circle, Loader2, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SchoolLogo } from '@/components/shared/school-logo';
import { LoadingScreen } from '@/components/shared/loading-screen';
import { useAuth } from '@/hooks/use-auth';
import { roleHome } from '@/lib/auth';
import { supabase } from '@/lib/supabaseClient';

const rules = [
  { label: 'At least 8 characters', test: (p: string) => p.length >= 8 },
  { label: 'Contains a letter', test: (p: string) => /[A-Za-z]/.test(p) },
  { label: 'Contains a number', test: (p: string) => /\d/.test(p) },
];

export default function ChangePassword() {
  const [, setLocation] = useLocation();
  const { loading, session, identity, refreshIdentity, signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) return <LoadingScreen />;
  if (!session || !identity?.role) return <Redirect to="/login" />;

  const forced = !!identity.must_change_password;
  const valid = rules.every((r) => r.test(password)) && password === confirm;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!valid) { setError('Password does not meet the rules, or the two entries differ.'); return; }
    setSaving(true);
    setError(null);
    const { error: updErr } = await supabase.auth.updateUser({ password });
    if (updErr) {
      setSaving(false);
      setError(/same|different/i.test(updErr.message) ? 'Choose a password different from your current one.' : updErr.message);
      return;
    }
    const { error: rpcErr } = await supabase.rpc('complete_password_change');
    if (rpcErr) { setSaving(false); setError(rpcErr.message); return; }
    const fresh = await refreshIdentity();
    setSaving(false);
    toast.success('Password changed.');
    setLocation(roleHome((fresh?.role || identity!.role)!));
  }

  return (
    <div className="min-h-[100dvh] flex items-center justify-center p-6 bg-background">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-6" noValidate>
        <div className="space-y-3 text-center">
          <div className="flex justify-center"><SchoolLogo size="lg" /></div>
          <h1 className="text-2xl font-heading font-bold">{forced ? 'Set a new password' : 'Change password'}</h1>
          {forced && <p className="text-sm text-muted-foreground">For your security, choose a new password before continuing.</p>}
        </div>

        {error && <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}

        <div className="space-y-2">
          <Label htmlFor="new-password">New password</Label>
          <Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={saving} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-password">Confirm new password</Label>
          <Input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={saving} />
        </div>

        <ul className="space-y-1 text-sm">
          {rules.map((r) => {
            const ok = r.test(password);
            return (
              <li key={r.label} className={`flex items-center gap-2 ${ok ? 'text-green-600' : 'text-muted-foreground'}`}>
                {ok ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}{r.label}
              </li>
            );
          })}
          <li className={`flex items-center gap-2 ${password && password === confirm ? 'text-green-600' : 'text-muted-foreground'}`}>
            {password && password === confirm ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}Both entries match
          </li>
        </ul>

        <Button type="submit" className="w-full" disabled={saving || !valid}>
          {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save password
        </Button>
        <button type="button" onClick={() => signOut().then(() => setLocation('/login'))}
          className="w-full flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <LogOut className="w-4 h-4" />Sign out
        </button>
      </form>
    </div>
  );
}
