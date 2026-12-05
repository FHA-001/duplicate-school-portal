import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Loader2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { CustomSessionGuard } from '@/components/shared/custom-session-guard';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';

type Hw = { id: string; title: string; description: string | null; due_date: string | null; created_at: string;
  class_subjects: { subjects: { name: string } | null; teachers: { profiles: { full_name: string } | null } | null } | null };

function dueInfo(due: string | null): { label: string; tone: 'default' | 'secondary' | 'destructive' } {
  if (!due) return { label: 'No due date', tone: 'secondary' };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(due + 'T00:00:00').getTime() - today.getTime()) / 86400000);
  if (days < 0) return { label: `Overdue by ${-days} day${days === -1 ? '' : 's'}`, tone: 'destructive' };
  if (days === 0) return { label: 'Due today', tone: 'destructive' };
  if (days === 1) return { label: 'Due tomorrow', tone: 'default' };
  return { label: `Due in ${days} days`, tone: 'secondary' };
}

export default function StudentHomework() {
  const { data: items = [], isLoading, error } = useQuery({
    queryKey: ['student_homework'],
    queryFn: async () => {
      const { data, error } = await supabase.from('homework')
        .select('id, title, description, due_date, created_at, class_subjects(subjects(name), teachers(profiles(full_name)))')
        .order('due_date', { ascending: true, nullsFirst: false }).limit(100);
      if (error) throw error; return (data ?? []) as unknown as Hw[];
    },
  });
  return (
    <CustomSessionGuard role="student">
      <DashboardLayout role="student">
        <PageHeader title="Homework" subtitle="Homework set by your teachers" />
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : error ? <p className="text-sm text-destructive">{errorMessage(error)}</p>
          : items.length === 0 ? <p className="text-sm text-muted-foreground">No homework right now.</p> : (
            <div className="space-y-4 max-w-3xl">
              {items.map((h) => {
                const d = dueInfo(h.due_date);
                return (
                  <Card key={h.id}><CardContent className="p-5 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div><h3 className="font-semibold text-lg leading-tight">{h.title}</h3>
                        <div className="text-sm text-muted-foreground">{h.class_subjects?.subjects?.name}{h.class_subjects?.teachers?.profiles?.full_name ? ` · ${h.class_subjects.teachers.profiles.full_name}` : ''}</div></div>
                      <Badge variant={d.tone}><CalendarClock className="w-3 h-3 mr-1" />{d.label}</Badge>
                    </div>
                    {h.description && <p className="text-sm whitespace-pre-wrap">{h.description}</p>}
                    {h.due_date && <div className="text-xs text-muted-foreground">Due {h.due_date}</div>}
                  </CardContent></Card>);
              })}
            </div>)}
      </DashboardLayout>
    </CustomSessionGuard>
  );
}
