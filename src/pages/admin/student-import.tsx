import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Download, FileSpreadsheet, KeyRound, Loader2, Printer, Upload } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { callFunction, errorMessage } from '@/lib/edge';
import { downloadCsv } from '@/lib/csv';
import { parseCsv } from '@/lib/csv-parse';
import { fetchAll } from '@/lib/fetch-all';
import { downloadLoginSlips, Slip } from '@/lib/login-slips';
import { useClasses } from '@/hooks/use-school-data';

const MAX_ROWS = 500;
const TEMPLATE_HEADER = ['full_name', 'class', 'admission_number', 'gender', 'date_of_birth', 'state_of_origin', 'lga_of_origin', 'address', 'weight_kg', 'height_cm', 'parent_name', 'parent_phone', 'parent_email'];
const TEMPLATE_ROWS = [
  ['Amina Ibrahim Musa', 'JSS 1A', '', 'female', '2013-05-14', 'Kano', 'Nassarawa', '12 Unity Road, Garki', '38', '145', 'Mrs Hauwa Musa', '08031234567', ''],
  ['Chukwuemeka Obi', 'JSS 1A', '', 'male', '14/02/2012', 'Anambra', 'Awka North', '', '', '', 'Mr Obi', '', 'obi.family@example.com'],
];
const ALIASES: Record<string, string> = {
  name: 'full_name', student_name: 'full_name', fullname: 'full_name', class_name: 'class', admission_no: 'admission_number', admission: 'admission_number', adm_no: 'admission_number',
  sex: 'gender', dob: 'date_of_birth', birth_date: 'date_of_birth', state: 'state_of_origin', lga: 'lga_of_origin', weight: 'weight_kg', height: 'height_cm',
  guardian_name: 'parent_name', guardian_phone: 'parent_phone', phone: 'parent_phone', guardian_email: 'parent_email', email: 'parent_email',
};

type Row = { line: number; errors: string[]; v: { full_name: string; class_id: string; class_name: string; admission_number: string; gender: string; date_of_birth: string; state: string; lga: string; address: string; weight: string; height: string; parent_name: string; parent_phone: string; parent_email: string } };
type Created = { name: string; className: string; login: string; password: string; admission: string; id: string; parentKey: string; parentName: string; parentPhone: string; parentEmail: string };
type Failed = { line: number; name: string; error: string };
type ParentCreated = { name: string; login: string; password: string; children: string };

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, '_');
function isoDate(v: string): string | null {
  const t = v.trim(); if (!t) return '';
  let y: number, m: number, d: number; let mt;
  if ((mt = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) { y = +mt[1]; m = +mt[2]; d = +mt[3]; }
  else if ((mt = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) { d = +mt[1]; m = +mt[2]; y = +mt[3]; }
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || dt.getTime() > Date.now() || y < 1990) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
const digits = (s: string) => s.replace(/\D/g, '');
async function pool<T>(items: T[], size: number, worker: (item: T) => Promise<void>, tick: (done: number) => void) {
  let next = 0; let done = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (next < items.length) { const i = next++; await worker(items[i]); tick(++done); } }));
}

function Warning() {
  return <div className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 p-3 text-sm flex gap-2"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
    <span>Passwords are shown <b>only once</b> and are not stored anywhere. Print the login slips (or save the CSV) before leaving this page.</span></div>;
}

function ImportTab() {
  const { data: classes = [] } = useClasses();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [fileName, setFileName] = useState('');
  const [progress, setProgress] = useState<{ label: string; done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ students: Created[]; failed: Failed[]; parents: ParentCreated[]; parentFailed: string[] } | null>(null);
  const [printing, setPrinting] = useState(false);

  const { data: existing = new Set<string>() } = useQuery({
    queryKey: ['existing_admission'],
    queryFn: async () => new Set((await fetchAll<any>((f, t) => supabase.from('students').select('admission_number').order('admission_number').range(f, t))).map((s) => String(s.admission_number).toLowerCase())),
  });

  useEffect(() => {
    if (!result) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h);
  }, [result]);

  const onFile = async (f: File) => {
    setResult(null);
    if (f.size > 1024 * 1024) { toast.error('The file is larger than 1 MB.'); return; }
    const table = parseCsv(await f.text());
    if (table.length < 2) { toast.error('The file has no data rows.'); return; }
    if (table.length - 1 > MAX_ROWS) { toast.error(`Import at most ${MAX_ROWS} students at a time.`); return; }
    const header = table[0].map((h) => { const n = norm(h); return ALIASES[n] ?? n; });
    for (const need of ['full_name', 'class']) if (!header.includes(need)) { toast.error(`The file needs a "${need}" column. Download the template to see the layout.`); return; }
    const byName = new Map(classes.filter((c) => c.is_active).map((c) => [c.name.trim().toLowerCase(), c.id]));
    const seen = new Set<string>();
    const out: Row[] = table.slice(1).map((cells, idx) => {
      const get = (k: string) => (cells[header.indexOf(k)] ?? '').trim();
      const errors: string[] = [];
      const full_name = get('full_name'); if (full_name.length < 2) errors.push('Name is missing');
      const class_name = get('class'); const class_id = byName.get(class_name.toLowerCase()) ?? '';
      if (!class_name) errors.push('Class is missing'); else if (!class_id) errors.push(`Class "${class_name}" does not exist (or is archived)`);
      const admission_number = get('admission_number');
      if (admission_number) { const k = admission_number.toLowerCase(); if (existing.has(k)) errors.push('Admission number already exists'); else if (seen.has(k)) errors.push('Admission number repeated in the file'); seen.add(k); }
      const g = get('gender').toLowerCase(); const gender = ['m', 'male', 'boy'].includes(g) ? 'male' : ['f', 'female', 'girl'].includes(g) ? 'female' : '';
      if (g && !gender) errors.push('Gender must be male or female');
      const dob = isoDate(get('date_of_birth')); if (dob === null) errors.push('Date of birth must be like 2013-05-14 or 14/05/2013');
      for (const [label, val] of [['Weight', get('weight_kg')], ['Height', get('height_cm')]] as const) if (val && !(Number(val) > 0)) errors.push(`${label} must be a positive number`);
      const pe = get('parent_email'); if (pe && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(pe)) errors.push('Parent email is not valid');
      return { line: idx + 2, errors, v: { full_name, class_id, class_name, admission_number, gender, date_of_birth: dob ?? '', state: get('state_of_origin'), lga: get('lga_of_origin'), address: get('address'),
        weight: get('weight_kg'), height: get('height_cm'), parent_name: get('parent_name'), parent_phone: get('parent_phone'), parent_email: pe } };
    });
    setRows(out); setFileName(f.name);
  };

  const valid = useMemo(() => (rows ?? []).filter((r) => r.errors.length === 0), [rows]);
  const invalid = (rows ?? []).length - valid.length;

  const run = async () => {
    if (!valid.length) return;
    const created: Created[] = []; const failed: Failed[] = [];
    try {
      setProgress({ label: 'Creating student accounts', done: 0, total: valid.length });
      await pool(valid, 3, async (r) => {
        try {
          const res = await callFunction<{ id: string; username: string | null; email: string; temporary_password: string; admission_number: string }>('create-user', {
            role: 'student', full_name: r.v.full_name,
            student: { class_id: r.v.class_id, admission_number: r.v.admission_number || undefined, gender: r.v.gender || undefined, date_of_birth: r.v.date_of_birth || undefined,
              address: r.v.address, state_of_origin: r.v.state, lga_of_origin: r.v.lga, weight: r.v.weight, height: r.v.height },
          });
          const pk = r.v.parent_email ? r.v.parent_email.toLowerCase() : digits(r.v.parent_phone).length >= 7 ? digits(r.v.parent_phone) : '';
          created.push({ name: r.v.full_name, className: r.v.class_name, login: res.username || res.email, password: res.temporary_password, admission: res.admission_number, id: res.id,
            parentKey: pk, parentName: r.v.parent_name, parentPhone: r.v.parent_phone, parentEmail: r.v.parent_email });
        } catch (e) { failed.push({ line: r.line, name: r.v.full_name, error: errorMessage(e) }); }
      }, (done) => setProgress({ label: 'Creating student accounts', done, total: valid.length }));

      // parents: one account per distinct email / phone, linked to all their children in this file
      const groups = new Map<string, Created[]>();
      created.forEach((c) => { if (c.parentKey) groups.set(c.parentKey, [...(groups.get(c.parentKey) ?? []), c]); });
      const parents: ParentCreated[] = []; const parentFailed: string[] = [];
      const list = [...groups.entries()];
      if (list.length) {
        setProgress({ label: 'Creating parent accounts', done: 0, total: list.length });
        await pool(list, 3, async ([key, kids]) => {
          const first = kids[0]; const name = first.parentName || `Parent/Guardian of ${first.name}`;
          const hasEmail = !!first.parentEmail;
          try {
            const res = await callFunction<{ username: string | null; email: string; temporary_password: string }>('create-user', {
              role: 'parent', full_name: name, email: hasEmail ? first.parentEmail : undefined, username: hasEmail ? undefined : `p${key}`, phone: first.parentPhone || undefined,
              parent: { student_ids: kids.map((k) => k.id) },
            });
            parents.push({ name, login: res.username || res.email, password: res.temporary_password, children: kids.map((k) => k.name).join(', ') });
          } catch (e) { parentFailed.push(`${name}: ${errorMessage(e)}`); }
        }, (done) => setProgress({ label: 'Creating parent accounts', done, total: list.length }));
      }
      setResult({ students: created.sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name)), failed: failed.sort((a, b) => a.line - b.line), parents, parentFailed });
      setRows(null);
      toast.success(`${created.length} student account(s) created.`);
    } catch (e) { toast.error(errorMessage(e)); } finally { setProgress(null); }
  };

  const slips = (): Slip[] => result ? [
    ...result.students.map((s) => ({ role: 'Student' as const, name: s.name, detail: `${s.className}  |  Adm. ${s.admission}`, login: s.login, password: s.password })),
    ...result.parents.map((p) => ({ role: 'Parent' as const, name: p.name, detail: `Parent of ${p.children}`.slice(0, 70), login: p.login, password: p.password })),
  ] : [];

  return (
    <div className="space-y-4">
      {!result && (
        <Card><CardContent className="p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={() => downloadCsv('student-import-template.csv', TEMPLATE_HEADER, TEMPLATE_ROWS)}><FileSpreadsheet className="w-4 h-4 mr-2" />Download template</Button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ''; }} />
            <Button onClick={() => fileRef.current?.click()} disabled={!!progress}><Upload className="w-4 h-4 mr-2" />Choose CSV file</Button>
            {fileName && rows && <span className="text-sm text-muted-foreground">{fileName}</span>}
          </div>
          <p className="text-sm text-muted-foreground">Required columns: <b>full_name</b> and <b>class</b> (must match an existing class name). Everything else is optional. Parent columns create one parent account per distinct email/phone and link all their children. Up to {MAX_ROWS} students per file. Save Excel files as "CSV (Comma delimited)".</p>
        </CardContent></Card>)}

      {rows && !result && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Badge>{valid.length} ready</Badge>{invalid > 0 && <Badge variant="destructive">{invalid} with problems (will be skipped)</Badge>}
            <Button onClick={run} disabled={!valid.length || !!progress}>{progress ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}{progress ? `${progress.label} ${progress.done}/${progress.total}...` : `Import ${valid.length} student${valid.length === 1 ? '' : 's'}`}</Button>
            <Button variant="ghost" onClick={() => setRows(null)} disabled={!!progress}>Cancel</Button>
          </div>
          <Card><CardContent className="p-0 overflow-x-auto max-h-[28rem] overflow-y-auto">
            <Table><TableHeader><TableRow><TableHead>Line</TableHead><TableHead>Name</TableHead><TableHead>Class</TableHead><TableHead>Adm. no.</TableHead><TableHead>Parent</TableHead><TableHead>Check</TableHead></TableRow></TableHeader>
              <TableBody>{rows.map((r) => (
                <TableRow key={r.line} className={r.errors.length ? 'bg-destructive/5' : ''}><TableCell>{r.line}</TableCell><TableCell className="font-medium">{r.v.full_name}</TableCell><TableCell>{r.v.class_name}</TableCell>
                  <TableCell className="font-mono text-xs">{r.v.admission_number || 'auto'}</TableCell><TableCell className="text-sm">{r.v.parent_name || r.v.parent_email || r.v.parent_phone || '-'}</TableCell>
                  <TableCell className={r.errors.length ? 'text-destructive text-sm' : 'text-green-700 text-sm'}>{r.errors.length ? r.errors.join('; ') : 'OK'}</TableCell></TableRow>))}</TableBody></Table>
          </CardContent></Card>
        </>)}

      {result && (
        <div className="space-y-4">
          <Warning />
          <div className="flex flex-wrap gap-3">
            <Button disabled={printing} onClick={async () => { setPrinting(true); try { await downloadLoginSlips(slips(), 'Login slips'); } catch (e) { toast.error(errorMessage(e)); } finally { setPrinting(false); } }}>
              {printing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Printer className="w-4 h-4 mr-2" />}Print login slips (PDF)</Button>
            <Button variant="outline" onClick={() => downloadCsv('new-logins.csv', ['Type', 'Name', 'Class / children', 'Username', 'Temporary password'],
              [...result.students.map((s) => ['Student', s.name, s.className, s.login, s.password]), ...result.parents.map((p) => ['Parent', p.name, p.children, p.login, p.password])])}><Download className="w-4 h-4 mr-2" />Download logins (CSV)</Button>
            <Button variant="ghost" onClick={() => { if (confirm('Leave this result? The passwords cannot be shown again.')) setResult(null); }}>Done</Button>
          </div>
          <p className="text-sm">Created <b>{result.students.length}</b> student(s) and <b>{result.parents.length}</b> parent(s). {result.failed.length > 0 && <span className="text-destructive">{result.failed.length} student row(s) failed.</span>}</p>
          {result.failed.length > 0 && <Card><CardContent className="p-4 text-sm space-y-1">{result.failed.map((f) => <div key={f.line}><b>Line {f.line}</b> {f.name}: <span className="text-destructive">{f.error}</span></div>)}</CardContent></Card>}
          {result.parentFailed.length > 0 && <Card><CardContent className="p-4 text-sm space-y-1">{result.parentFailed.map((m, i) => <div key={i} className="text-destructive">{m}</div>)}</CardContent></Card>}
        </div>)}
    </div>
  );
}

function ResetTab() {
  const { data: classes = [] } = useClasses();
  const [classId, setClassId] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [slipsData, setSlipsData] = useState<Slip[] | null>(null);
  const [printing, setPrinting] = useState(false);
  const { data: students = [], isLoading } = useQuery({
    queryKey: ['reset_class_students', classId], enabled: !!classId,
    queryFn: () => fetchAll<any>((f, t) => supabase.from('students').select('id, admission_number, profiles(full_name, username)').eq('class_id', classId).eq('lifecycle_status', 'active').order('admission_number').range(f, t)),
  });
  useEffect(() => { if (!slipsData) return; const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; }; window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [slipsData]);
  const className = classes.find((c) => c.id === classId)?.name ?? '';

  const run = async () => {
    const out: Slip[] = []; const failed: string[] = [];
    setProgress({ done: 0, total: students.length });
    await pool(students, 3, async (s) => {
      try { const r = await callFunction<{ temporary_password: string }>('reset-password', { user_id: s.id }); out.push({ role: 'Student', name: s.profiles?.full_name ?? '', detail: `${className}  |  Adm. ${s.admission_number}`, login: s.profiles?.username ?? s.admission_number, password: r.temporary_password }); }
      catch (e) { failed.push(`${s.profiles?.full_name}: ${errorMessage(e)}`); }
    }, (done) => setProgress({ done, total: students.length }));
    setProgress(null);
    out.sort((a, b) => a.name.localeCompare(b.name)); setSlipsData(out);
    if (failed.length) toast.error(`${failed.length} reset(s) failed: ${failed[0]}`); else toast.success(`${out.length} password(s) reset.`);
  };

  return (
    <div className="space-y-4">
      <Card><CardContent className="p-5 space-y-4">
        <p className="text-sm text-muted-foreground">Gives every active student in a class a <b>new unique temporary password</b> and prints their slips. Their old passwords stop working immediately. Useful at the start of a session, or when slips were lost.</p>
        <div className="max-w-xs space-y-2"><Label>Class</Label>
          <Select value={classId} onValueChange={(v) => { setClassId(v); setSlipsData(null); }}><SelectTrigger><SelectValue placeholder="Choose class" /></SelectTrigger>
            <SelectContent>{classes.filter((c) => c.is_active).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
        {classId && <Button variant="destructive" disabled={!students.length || !!progress || isLoading}
          onClick={() => { if (confirm(`Reset the passwords of ${students.length} student(s) in ${className}? Their current passwords will stop working.`)) void run(); }}>
          {progress ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <KeyRound className="w-4 h-4 mr-2" />}{progress ? `Resetting ${progress.done}/${progress.total}...` : `Reset ${students.length} password${students.length === 1 ? '' : 's'}`}</Button>}
      </CardContent></Card>
      {slipsData && (
        <div className="space-y-3"><Warning />
          <div className="flex flex-wrap gap-3">
            <Button disabled={printing || !slipsData.length} onClick={async () => { setPrinting(true); try { await downloadLoginSlips(slipsData, `Login slips - ${className}`); } catch (e) { toast.error(errorMessage(e)); } finally { setPrinting(false); } }}>
              {printing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Printer className="w-4 h-4 mr-2" />}Print login slips (PDF)</Button>
            <Button variant="ghost" onClick={() => { if (confirm('Leave this result? The passwords cannot be shown again.')) setSlipsData(null); }}>Done</Button>
          </div>
        </div>)}
    </div>
  );
}

export default function AdminStudentImport() {
  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Student Import & Login Slips" subtitle="Add a whole class from a spreadsheet and print login slips" />
        <Tabs defaultValue="import" className="space-y-4">
          <TabsList><TabsTrigger value="import">Import from CSV</TabsTrigger><TabsTrigger value="reset">Reset a class's passwords</TabsTrigger></TabsList>
          <TabsContent value="import"><ImportTab /></TabsContent>
          <TabsContent value="reset"><ResetTab /></TabsContent>
        </Tabs>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
