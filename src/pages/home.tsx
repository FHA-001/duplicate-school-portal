import { useEffect } from 'react';
import { Link, useLocation } from 'wouter';
import { BookOpen, GraduationCap, LogIn, Mail, MapPin, Phone, Globe, Users, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { SchoolLogo } from '@/components/shared/school-logo';
import { LoadingScreen } from '@/components/shared/loading-screen';
import { useAuth } from '@/hooks/use-auth';
import { useBranding } from '@/hooks/use-branding';
import { roleHome } from '@/lib/auth';

const FEATURES = [
  { icon: Users, title: 'Parents', text: "Follow your children's results, pay and track school fees, and read school announcements." },
  { icon: GraduationCap, title: 'Students', text: 'See published results, download your report card and check homework.' },
  { icon: BookOpen, title: 'Teachers', text: 'Enter and submit results, set homework and keep in touch with your classes.' },
  { icon: Wallet, title: 'School office', text: 'Manage admissions, classes, fees and results review in one secure place.' },
];

const siteUrl = (w: string) => (/^https?:\/\//i.test(w) ? w : `https://${w}`);

export default function Home() {
  const [, setLocation] = useLocation();
  const { loading, identity } = useAuth();
  const b = useBranding();

  // Signed-in visitors go straight to their own area
  useEffect(() => {
    if (loading || !identity?.role) return;
    setLocation(identity.must_change_password ? '/change-password' : roleHome(identity.role));
  }, [loading, identity, setLocation]);

  if (loading || identity?.role) return <LoadingScreen />;

  return (
    <div className="min-h-[100dvh] flex flex-col bg-background">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0"><SchoolLogo size="sm" /><span className="font-heading font-bold truncate">{b.school_name}</span></div>
          <Link href="/login"><Button size="sm"><LogIn className="w-4 h-4 mr-2" />Sign in</Button></Link>
        </div>
      </header>

      <section className="relative text-primary-foreground bg-primary bg-cover bg-center" style={b.backgroundUrl ? { backgroundImage: `url(${b.backgroundUrl})` } : undefined}>
        <div className={`absolute inset-0 ${b.backgroundUrl ? 'bg-black/55' : 'bg-gradient-to-br from-black/10 to-black/40'}`} />
        <div className="relative mx-auto max-w-6xl px-4 py-20 sm:py-28 text-center text-white">
          <h1 className="text-3xl sm:text-5xl font-heading font-bold leading-tight">{b.school_name}</h1>
          {b.motto && <p className="mt-4 text-lg sm:text-xl text-white/90 italic">{b.motto}</p>}
          <p className="mt-6 max-w-2xl mx-auto text-white/90">Welcome to the school portal. Sign in to see results, fees, homework and announcements.</p>
          <Link href="/login"><Button size="lg" variant="secondary" className="mt-8"><LogIn className="w-5 h-5 mr-2" />Sign in to the portal</Button></Link>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 w-full">
        <h2 className="text-2xl font-heading font-bold text-center mb-8">One portal for the whole school</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <Card key={f.title}><CardContent className="p-5 space-y-2">
              <div className="rounded-lg bg-primary/10 text-primary w-10 h-10 flex items-center justify-center"><f.icon className="w-5 h-5" /></div>
              <h3 className="font-semibold">{f.title}</h3><p className="text-sm text-muted-foreground">{f.text}</p>
            </CardContent></Card>))}
        </div>
      </section>

      {(b.address || b.phone || b.email || b.website) && (
        <section className="border-t bg-muted/40">
          <div className="mx-auto max-w-6xl px-4 py-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
            {b.address && <div className="flex gap-3"><MapPin className="w-4 h-4 mt-0.5 text-primary shrink-0" /><span>{b.address}</span></div>}
            {b.phone && <div className="flex gap-3"><Phone className="w-4 h-4 mt-0.5 text-primary shrink-0" /><a href={`tel:${b.phone.replace(/[^\d+]/g, '')}`} className="hover:underline">{b.phone}</a></div>}
            {b.email && <div className="flex gap-3"><Mail className="w-4 h-4 mt-0.5 text-primary shrink-0" /><a href={`mailto:${b.email}`} className="hover:underline break-all">{b.email}</a></div>}
            {b.website && <div className="flex gap-3"><Globe className="w-4 h-4 mt-0.5 text-primary shrink-0" /><a href={siteUrl(b.website)} target="_blank" rel="noopener noreferrer" className="hover:underline break-all">{b.website}</a></div>}
          </div>
        </section>)}

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        &copy; {new Date().getFullYear()} {b.school_name} · <Link href="/privacy-policy" className="underline">Privacy policy</Link>
      </footer>
    </div>
  );
}
