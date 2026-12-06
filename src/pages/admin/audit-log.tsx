import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Loader2, Search } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { downloadCsv } from '@/lib/csv';
import { dateTime } from '@/lib/results';

const LABELS: Record<string, string> = {
  create_user: 'Account created', reset_password: 'Password reset', activate_user: 'Account enabled', deactivate_user: 'Account disabled',
  approve_sheet: 'Results approved', reject_sheet: 'Results rejected', reopen_sheet: 'Results reopened', unpublish_sheet: 'Results unpublished',
  publish_class_results: 'Results published', set_current_term: 'Current term changed', save_assessment_structure: 'Assessment structure changed',
  create_payment_submission: 'Payment submitted', review_payment_submission: 'Payment reviewed',
};
const ALL = '__all__';
const PAGE = 200;

type Log = { id: number; actor_id: string | null; action: string; entity: string; entity_id: string | null; details: any; created_at: string };

export default function AdminAuditLog() {
  const [limit, setLimit] = useState(PAGE);
  const [action, setAction] = useState(ALL);
  const [query, setQuery] = useState('');

  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: ['audit_log', limit], placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data: logs, error } = await supabase.from('audit_log').select('id, actor_id, action, entity, entity_id, details, created_at').order('created_at', { ascending: false }).limit(limit);
      if (error) throw error;
      const rows = (logs ?? []) as Log[];
      const ids = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))] as string[];
      const names = new Map<string, string>();
      for (let i = 0; i < ids.length; i += 50) {
        const { data: ps } = await supabase.from('profiles').select('id, full_name, role').in('id', ids.slice(i, i + 50));
        (ps ?? []).forEach((p: any) => names.set(p.id, `${p.full_name} (${p.role})`));
      }
      return { rows, names };
    },
  });

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.rows ?? []).filter((r) => (action === ALL || r.action === action) &&
      (!q || `${data?.names.get(r.actor_id ?? '') ?? ''} ${r.action} ${JSON.stringify(r.details ?? '')}`.toLowerCase().includes(q)));
  }, [data, action, query]);
  const who = (r: Log) => (r.actor_id ? data?.names.get(r.actor_id) ?? 'Unknown user' : 'System');
  const detail = (d: any) => (d && typeof d === 'object' ? Object.entries(d).filter(([, v]) => typeof v !== 'object').map(([k, v]) => `${k}: ${v}`).join(' · ') : '');

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Audit Log" subtitle="Who did what: sensitive actions recorded by the system"
          actions={<Button variant="outline" disabled={!shown.length} onClick={() => downloadCsv('audit-log.csv', ['When', 'Who', 'Action', 'Details'], shown.map((r) => [new Date(r.created_at).toISOString(), who(r), LABELS[r.action] ?? r.action, detail(r.details)]))}><Download className="w-4 h-4 mr-2" />Download CSV</Button>} />
        <div className="flex flex-wrap gap-3 mb-4">
          <div className="relative flex-1 min-w-56 max-w-md"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search by person or detail" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          <Select value={action} onValueChange={setAction}><SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All actions</SelectItem>{Object.entries(LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select>
        </div>
        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No matching entries.</p> : (
              <Table><TableHeader><TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>Action</TableHead><TableHead>Details</TableHead></TableRow></TableHeader>
                <TableBody>{shown.map((r) => (
                  <TableRow key={r.id}><TableCell className="text-sm whitespace-nowrap">{dateTime(r.created_at)}</TableCell><TableCell className="text-sm">{who(r)}</TableCell>
                    <TableCell className="font-medium">{LABELS[r.action] ?? r.action}</TableCell><TableCell className="text-xs text-muted-foreground max-w-md break-words">{detail(r.details)}</TableCell></TableRow>))}</TableBody></Table>)}
        </CardContent></Card>
        <div className="mt-3 flex items-center gap-3 text-sm text-muted-foreground">
          <span>Showing the latest {data?.rows.length ?? 0} entries{shown.length !== (data?.rows.length ?? 0) ? ` (${shown.length} match your filter)` : ''}.</span>
          {(data?.rows.length ?? 0) >= limit && <Button size="sm" variant="outline" disabled={isFetching} onClick={() => setLimit((l) => l + PAGE)}>{isFetching && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Load older</Button>}
        </div>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
