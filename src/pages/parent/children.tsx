import { Link } from 'wouter';
import { Award, Banknote, Loader2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { CustomSessionGuard } from '@/components/shared/custom-session-guard';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useMyChildren } from '@/hooks/use-my-children';
import { errorMessage } from '@/lib/edge';

export default function ParentChildren() {
  const { data: children = [], isLoading, error } = useMyChildren();
  return (
    <CustomSessionGuard role="parent">
      <DashboardLayout role="parent">
        <PageHeader title="My Children" subtitle="Children linked to your account" />
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : error ? <p className="text-sm text-destructive">{errorMessage(error)}</p>
          : children.length === 0 ? <p className="text-sm text-muted-foreground">No children are linked to your account yet. Please contact the school.</p> : (
            <div className="grid gap-4 md:grid-cols-2">
              {children.map((c) => (
                <Card key={c.id}><CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div><div className="text-lg font-semibold">{c.profiles?.full_name}</div>
                      <div className="text-sm text-muted-foreground">Admission no. <span className="font-mono">{c.admission_number}</span></div></div>
                    <Badge variant="secondary" className="capitalize">{c.lifecycle_status}</Badge>
                  </div>
                  <div className="text-sm">Class: <b>{c.classes?.name ?? 'Not assigned'}</b></div>
                  <div className="flex flex-wrap gap-2">
                    <Link href="/parent/grades"><Button size="sm" variant="outline"><Award className="w-4 h-4 mr-2" />Results</Button></Link>
                    <Link href="/parent/fees"><Button size="sm" variant="outline"><Banknote className="w-4 h-4 mr-2" />Fees</Button></Link>
                  </div>
                </CardContent></Card>
              ))}
            </div>)}
      </DashboardLayout>
    </CustomSessionGuard>
  );
}
