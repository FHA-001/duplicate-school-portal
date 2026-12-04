import { Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { Award, Book, BookOpen, GraduationCap, Loader2, Megaphone, TrendingUp } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { CustomSessionGuard } from '@/components/shared/custom-session-guard';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/hooks/use-auth';
import { useTerms, termLabel } from '@/hooks/use-school-data';
import { supabase } from '@/lib/supabaseClient';
import { fmt } from '@/lib/results';
import { getTimeBasedGreeting } from '@/lib/greeting';

function Stat({ icon: Icon, label, value }: { icon: any; label: string; value: string | number }) {
  return (<Card><CardContent className="p-5 flex items-center gap-4">
    <div className="rounded-lg bg-primary/10 p-3"><Icon className="w-5 h-5 text-primary" /></div>
    <div><div className="text-2xl font-bold">{value}</div><div className="text-sm text-muted-foreground">{label}</div></div>
  </CardContent></Card>);
}
const Quick = ({ href, icon: Icon, label }: { href: string; icon: any; label: string }) => (
  <Link href={href}><Card className="hover:bg-muted/50 cursor-pointer"><CardContent className="p-4 flex items-center gap-3"><Icon className="w-5 h-5 text-primary" /><span className="font-medium">{label}</span></CardContent></Card></Link>
);

export default function StudentDashboard() {
  const { identity } = useAuth();
  const { data: terms = [] } = useTerms();
  const me = identity?.profile_id;
  const current = terms.find((t) => t.is_current) ?? terms[0];

  const { data: info, isLoading } = useQuery({
    queryKey: ['student_dashboard', me], enabled: !!me,
    queryFn: async () => {
      const { data: s, error } = await supabase.from('students').select('id, class_id, classes(name, levels(uses_subject_enrollment))').eq('id', me!).maybeSingle();
      if (error) throw error;
      if (!s) return { className: null as string | null, subjects: 0 };
      const cls = (s as any).classes;
      let subjects = 0;
      if (s.class_id) {
        if (cls?.levels?.uses_subject_enrollment) {
          const { count } = await supabase.from('student_subject_enrollments').select('class_subject_id', { count: 'exact', head: true }).eq('student_id', me!);
          subjects = count ?? 0;
        } else {
          const { count } = await supabase.from('class_subjects').select('id', { count: 'exact', head: true }).eq('class_id', s.class_id).eq('is_active', true);
          subjects = count ?? 0;
        }
      }
      return { className: (cls?.name as string) ?? null, subjects };
    },
  });

  // Average of published subject totals for the current term (display only)
  const { data: average = null } = useQuery({
    queryKey: ['student_average', me, current?.id], enabled: !!me && !!current,
    queryFn: async () => {
      const { data, error } = await supabase.from('score_entries')
        .select('sheet_id, score, result_sheets!inner(term_id, status)')
        .eq('student_id', me!).eq('result_sheets.term_id', current!.id).eq('result_sheets.status', 'published');
      if (error) throw error;
      const totals = new Map<string, number>();
      (data ?? []).forEach((r: any) => totals.set(r.sheet_id, (totals.get(r.sheet_id) ?? 0) + Number(r.score ?? 0)));
      if (!totals.size) return null;
      return [...totals.values()].reduce((a, b) => a + b, 0) / totals.size;
    },
  });

  const first = (identity?.full_name ?? '').split(' ')[0];
  return (
    <CustomSessionGuard role="student">
      <DashboardLayout role="student">
        <PageHeader title={getTimeBasedGreeting(first || undefined)} subtitle={current ? `Current term: ${termLabel(current)}` : 'Welcome to your student portal'} />
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat icon={GraduationCap} label="My class" value={info?.className ?? 'Not assigned'} />
              <Stat icon={BookOpen} label="Subjects offered" value={info?.subjects ?? 0} />
              <Stat icon={TrendingUp} label="Average (published results)" value={average === null ? '-' : fmt(Math.round(average * 100) / 100)} />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Quick href="/student/grades" icon={Award} label="My results" />
              <Quick href="/student/homework" icon={Book} label="Homework" />
              <Quick href="/student/announcements" icon={Megaphone} label="Announcements" />
            </div>
          </div>)}
      </DashboardLayout>
    </CustomSessionGuard>
  );
}
