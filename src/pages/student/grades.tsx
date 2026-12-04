import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { CustomSessionGuard } from '@/components/shared/custom-session-guard';
import { PageHeader } from '@/components/shared/page-header';
import { ResultsView } from '@/components/results/results-view';
import { useAuth } from '@/hooks/use-auth';

export default function StudentGrades() {
  const { identity } = useAuth();
  return (
    <CustomSessionGuard role="student">
      <DashboardLayout role="student">
        <PageHeader title="My Results" subtitle="Published results for each term" />
        {identity?.profile_id && <ResultsView studentId={identity.profile_id} />}
      </DashboardLayout>
    </CustomSessionGuard>
  );
}
