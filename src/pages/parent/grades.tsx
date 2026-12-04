import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { CustomSessionGuard } from '@/components/shared/custom-session-guard';
import { PageHeader } from '@/components/shared/page-header';
import { ResultsView } from '@/components/results/results-view';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';

export default function ParentGrades() {
  const [childId, setChildId] = useState('');
  // RLS returns only the children linked to this parent
  const { data: children = [], isLoading, error } = useQuery({
    queryKey: ['my_children'],
    queryFn: async () => {
      const { data, error } = await supabase.from('students').select('id, admission_number, profiles(full_name)').order('admission_number');
      if (error) throw error;
      return (data ?? []) as unknown as { id: string; admission_number: string; profiles: { full_name: string } | null }[];
    },
  });
  useEffect(() => { if (!childId && children.length) setChildId(children[0].id); }, [children, childId]);

  return (
    <CustomSessionGuard role="parent">
      <DashboardLayout role="parent">
        <PageHeader title="Children's Results" subtitle="Published results for your linked children" />
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : error ? <p className="text-sm text-destructive">{errorMessage(error)}</p>
          : children.length === 0 ? <p className="text-sm text-muted-foreground">No children are linked to your account yet. Please contact the school.</p> : (
            <div className="space-y-4">
              {children.length > 1 && (
                <div className="max-w-xs space-y-2"><Label>Child</Label>
                  <Select value={childId} onValueChange={setChildId}><SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{children.map((c) => <SelectItem key={c.id} value={c.id}>{c.profiles?.full_name}</SelectItem>)}</SelectContent></Select></div>)}
              {children.length === 1 && <p className="font-medium">{children[0].profiles?.full_name} <span className="text-xs font-mono text-muted-foreground">{children[0].admission_number}</span></p>}
              {childId && <ResultsView studentId={childId} />}
            </div>)}
      </DashboardLayout>
    </CustomSessionGuard>
  );
}
