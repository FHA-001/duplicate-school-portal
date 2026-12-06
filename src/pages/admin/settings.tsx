import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Plus, Trash2, Upload, Star, Lock, Unlock } from 'lucide-react';
import { Link } from 'wouter';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/lib/supabaseClient';
import { brandingUrl } from '@/hooks/use-branding';

type SchoolSettings = {
  school_name: string; short_name: string; motto: string | null; address: string | null; phone: string | null;
  email: string | null; website: string | null; principal_name: string | null;
  logo_path: string | null; login_background_path: string | null; primary_color: string | null; principal_signature_path: string | null;
};
type Preset = { id: string; name: string; school_name: string; short_name: string; motto: string | null; address: string | null; phone: string | null; email: string | null; website: string | null; principal_name: string | null; primary_color: string | null; logo_path: string | null; login_background_path: string | null; principal_signature_path: string | null };
type Level = { id: string; code: string; name: string; sort_order: number };
type Component = { id?: string; code: string; name: string; max_score: number };

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const errMsg = (e: any) => e?.message || 'Something went wrong';

// ---------------------------------------------------------------- School details
function SchoolDetails() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['school_settings'],
    queryFn: async () => {
      const { data, error } = await supabase.from('school_settings').select('*').single();
      if (error) throw error;
      return data as SchoolSettings;
    },
  });
  const [form, setForm] = useState<SchoolSettings | null>(null);
  useEffect(() => { if (data) setForm(data); }, [data]);

  const save = useMutation({
    mutationFn: async (f: SchoolSettings) => {
      if (!f.school_name.trim() || !f.short_name.trim()) throw new Error('School name and short name are required.');
      const colour = (f.primary_color ?? '').trim();
      if (colour && !/^#[0-9a-fA-F]{6}$/.test(colour)) throw new Error('Brand colour must look like #1E3A8A.');
      const { error } = await supabase.from('school_settings').update({
        school_name: f.school_name.trim(), short_name: f.short_name.trim(), motto: f.motto, address: f.address,
        phone: f.phone, email: f.email, website: f.website, principal_name: f.principal_name, primary_color: colour || null,
      }).eq('id', true);
      if (error) throw error;
    },
    onSuccess: () => { toast.success('School details saved.'); qc.invalidateQueries({ queryKey: ['school_settings'] }); qc.invalidateQueries({ queryKey: ['branding'] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (isLoading || !form) return <Loader2 className="w-5 h-5 animate-spin" />;
  const field = (key: keyof SchoolSettings, label: string) => (
    <div className="space-y-2">
      <Label htmlFor={key}>{label}</Label>
      <Input id={key} value={(form[key] as string) ?? ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </div>
  );
  return (
    <Card>
      <CardHeader><CardTitle>School details</CardTitle><CardDescription>Shown on the login page, report cards and receipts.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {field('school_name', 'School name')}{field('short_name', 'Short name')}
          {field('motto', 'Motto')}{field('principal_name', 'Principal')}
          {field('address', 'Address')}{field('phone', 'Phone')}
          {field('email', 'Email')}{field('website', 'Website')}
        </div>
        <div className="space-y-2 max-w-sm"><Label htmlFor="primary_color">Brand colour</Label>
          <div className="flex items-center gap-3">
            <input type="color" aria-label="Pick brand colour" className="h-10 w-14 rounded border cursor-pointer" value={/^#[0-9a-fA-F]{6}$/.test(form.primary_color ?? '') ? form.primary_color! : '#1e3a8a'} onChange={(e) => setForm({ ...form, primary_color: e.target.value })} />
            <Input id="primary_color" placeholder="#1E3A8A" value={form.primary_color ?? ''} onChange={(e) => setForm({ ...form, primary_color: e.target.value })} />
          </div>
          <p className="text-xs text-muted-foreground">Used for buttons and highlights across the portal and for report-card and receipt headers. Leave empty for the default.</p></div>
        <Button onClick={() => save.mutate(form)} disabled={save.isPending}>
          {save.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save details
        </Button>
      </CardContent>
    </Card>
  );
}

// Delete an old branding file only when no saved preset still points at it
async function removeIfUnused(path: string | null) {
  if (!path) return;
  const { data } = await supabase.from('brand_presets').select('id').or(`logo_path.eq.${path},login_background_path.eq.${path},principal_signature_path.eq.${path}`).limit(1);
  if (!data || data.length === 0) await supabase.storage.from('branding').remove([path]);
}

// ---------------------------------------------------------------- Branding uploads
function ImageUploader({ title, description, column, currentPath }: { title: string; description: string; column: 'logo_path' | 'login_background_path' | 'principal_signature_path'; currentPath: string | null }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!IMAGE_TYPES.includes(file.type)) throw new Error('Use a PNG, JPG or WebP image.');
      if (file.size > MAX_IMAGE_BYTES) throw new Error('Image must be 5 MB or smaller.');
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `${column === 'logo_path' ? 'logo' : column === 'principal_signature_path' ? 'signature' : 'login-bg'}-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from('branding').upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) throw upErr;
      const { error } = await supabase.from('school_settings').update({ [column]: path }).eq('id', true);
      if (error) { await supabase.storage.from('branding').remove([path]); throw error; }
      await removeIfUnused(currentPath);
    },
    onSuccess: () => { toast.success(`${title} updated.`); qc.invalidateQueries({ queryKey: ['school_settings'] }); qc.invalidateQueries({ queryKey: ['branding'] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('school_settings').update({ [column]: null }).eq('id', true);
      if (error) throw error;
      await removeIfUnused(currentPath);
    },
    onSuccess: () => { toast.success(`${title} removed.`); qc.invalidateQueries({ queryKey: ['school_settings'] }); qc.invalidateQueries({ queryKey: ['branding'] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const url = brandingUrl(currentPath);
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-lg border border-dashed p-3 flex items-center justify-center min-h-32 bg-muted/30">
          {url ? <img src={url} alt={title} className="max-h-40 rounded object-contain" /> : <span className="text-sm text-muted-foreground">No image set</span>}
        </div>
        <input ref={inputRef} type="file" accept={IMAGE_TYPES.join(',')} className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ''; }} />
        <div className="flex gap-2">
          <Button onClick={() => inputRef.current?.click()} disabled={upload.isPending}>
            {upload.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}Upload
          </Button>
          {url && <Button variant="outline" onClick={() => remove.mutate()} disabled={remove.isPending}><Trash2 className="w-4 h-4 mr-2" />Remove</Button>}
        </div>
      </CardContent>
    </Card>
  );
}

function Branding() {
  const { data } = useQuery({
    queryKey: ['school_settings'],
    queryFn: async () => { const { data, error } = await supabase.from('school_settings').select('*').single(); if (error) throw error; return data as SchoolSettings; },
  });
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <ImageUploader title="School logo" description="PNG, JPG or WebP, up to 5 MB. Square images look best." column="logo_path" currentPath={data?.logo_path ?? null} />
      <ImageUploader title="Login background" description="Shown beside the sign-in form on large screens. Landscape photo, up to 5 MB." column="login_background_path" currentPath={data?.login_background_path ?? null} />
      <ImageUploader title="Principal signature" description="PNG with a transparent or white background works best. Printed on report cards." column="principal_signature_path" currentPath={data?.principal_signature_path ?? null} />
    </div>
  );
}

// ---------------------------------------------------------------- Assessment structure
const slug = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'item';

function LevelStructure({ level }: { level: Level }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['assessment_components', level.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('assessment_components').select('id, code, name, max_score').eq('level_id', level.id).order('sort_order');
      if (error) throw error;
      return (data || []).map((c: any) => ({ ...c, max_score: Number(c.max_score) })) as Component[];
    },
  });
  const [rows, setRows] = useState<Component[]>([]);
  useEffect(() => { if (data) setRows(data); }, [data]);
  const total = rows.reduce((a, r) => a + (Number.isFinite(r.max_score) ? r.max_score : 0), 0);
  const names = rows.map((r) => r.name.trim().toLowerCase());
  const invalid = rows.length === 0 || rows.some((r) => !r.name.trim() || !(r.max_score > 0)) || new Set(names).size !== names.length;

  const save = useMutation({
    mutationFn: async () => {
      const used = new Set<string>();
      const payload = rows.map((r) => {
        let code = r.code || slug(r.name); let i = 2; const base = code;
        while (used.has(code)) code = `${base}_${i++}`;
        used.add(code);
        return { code, name: r.name.trim(), max_score: r.max_score };
      });
      const { error } = await supabase.rpc('save_assessment_structure', { p_level: level.id, p_components: payload });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(`${level.name} structure saved.`); qc.invalidateQueries({ queryKey: ['assessment_components', level.id] }); },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (isLoading) return <Loader2 className="w-5 h-5 animate-spin" />;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3">{level.name}
          <Badge variant={total === 100 ? 'default' : 'destructive'}>Total: {total} / 100</Badge></CardTitle>
        <CardDescription>Maximum marks for each part of a student's result. They must add up to exactly 100.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.map((r, i) => (
          <div key={r.code || i} className="grid grid-cols-[1fr_6rem_auto] gap-2 items-center">
            <Input aria-label="Component name" value={r.name} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
            <Input aria-label="Maximum score" type="number" min={1} max={100} value={Number.isFinite(r.max_score) ? r.max_score : ''}
              onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, max_score: e.target.value === '' ? NaN : Number(e.target.value) } : x))} />
            <Button variant="ghost" size="icon" aria-label="Remove row" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="w-4 h-4" /></Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 pt-2">
          <Button variant="outline" onClick={() => setRows([...rows, { code: '', name: '', max_score: 0 }])}><Plus className="w-4 h-4 mr-2" />Add part</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || total !== 100 || invalid}>
            {save.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save structure
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Locked automatically once results of this level are submitted, approved or published (reopen them first to change it).</p>
      </CardContent>
    </Card>
  );
}

function AssessmentStructure() {
  const { data: levels = [], isLoading } = useQuery({
    queryKey: ['levels'],
    queryFn: async () => { const { data, error } = await supabase.from('levels').select('id, code, name, sort_order').order('sort_order'); if (error) throw error; return data as Level[]; },
  });
  if (isLoading) return <Loader2 className="w-5 h-5 animate-spin" />;
  if (!levels.length) return <p className="text-sm text-muted-foreground">No levels found. Run SQL file 015.</p>;
  return (
    <Tabs defaultValue={levels[0].code}>
      <TabsList className="flex-wrap h-auto">{levels.map((l) => <TabsTrigger key={l.id} value={l.code}>{l.name}</TabsTrigger>)}</TabsList>
      {levels.map((l) => <TabsContent key={l.id} value={l.code}><LevelStructure level={l} /></TabsContent>)}
    </Tabs>
  );
}

// ---------------------------------------------------------------- Academic calendar
type Session = { id: string; name: string; start_date: string; end_date: string; is_current: boolean };
type Term = { id: string; session_id: string; name: string; term_no: number; is_current: boolean; results_open: boolean };

function Calendar() {
  const qc = useQueryClient();
  const refresh = () => { qc.invalidateQueries({ queryKey: ['sessions'] }); qc.invalidateQueries({ queryKey: ['terms'] }); };
  const { data: sessions = [] } = useQuery({
    queryKey: ['sessions'],
    queryFn: async () => { const { data, error } = await supabase.from('academic_sessions').select('*').order('start_date', { ascending: false }); if (error) throw error; return data as Session[]; },
  });
  const { data: terms = [] } = useQuery({
    queryKey: ['terms'],
    queryFn: async () => { const { data, error } = await supabase.from('terms').select('*').order('term_no'); if (error) throw error; return data as Term[]; },
  });
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');

  const create = useMutation({
    mutationFn: async () => {
      if (!name.trim() || !start || !end) throw new Error('Enter the session name and both dates.');
      if (end <= start) throw new Error('End date must be after the start date.');
      const { data: s, error } = await supabase.from('academic_sessions').insert({ name: name.trim(), start_date: start, end_date: end }).select('id').single();
      if (error) throw error;
      const { error: tErr } = await supabase.from('terms').insert(['First Term', 'Second Term', 'Third Term'].map((n, i) => ({ session_id: s.id, name: n, term_no: i + 1 })));
      if (tErr) throw tErr;
    },
    onSuccess: () => { toast.success('Session created with three terms.'); setName(''); setStart(''); setEnd(''); refresh(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const setCurrent = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.rpc('set_current_term', { p_term: id }); if (error) throw error; },
    onSuccess: () => { toast.success('Current term updated.'); refresh(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const toggleOpen = useMutation({
    mutationFn: async ({ id, open }: { id: string; open: boolean }) => { const { error } = await supabase.from('terms').update({ results_open: open }).eq('id', id); if (error) throw error; },
    onSuccess: () => refresh(),
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>New academic session</CardTitle><CardDescription>Creates the session with First, Second and Third terms.</CardDescription></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-4 items-end">
          <div className="space-y-2"><Label>Name</Label><Input placeholder="2026/2027" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-2"><Label>Starts</Label><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
          <div className="space-y-2"><Label>Ends</Label><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
          <Button onClick={() => create.mutate()} disabled={create.isPending}>{create.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Create</Button>
        </CardContent>
      </Card>
      {sessions.length === 0 && <p className="text-sm text-muted-foreground">No sessions yet. Create the first one above, then mark a term as current.</p>}
      {sessions.map((s) => (
        <Card key={s.id}>
          <CardHeader><CardTitle className="flex items-center gap-2">{s.name}{s.is_current && <Badge>Current session</Badge>}</CardTitle>
            <CardDescription>{s.start_date} to {s.end_date}</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {terms.filter((t) => t.session_id === s.id).map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                <div className="flex items-center gap-2 font-medium">{t.name}{t.is_current && <Badge variant="secondary"><Star className="w-3 h-3 mr-1" />Current</Badge>}</div>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    {t.results_open ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    Result entry {t.results_open ? 'open' : 'closed'}
                    <Switch checked={t.results_open} onCheckedChange={(open) => toggleOpen.mutate({ id: t.id, open })} />
                  </label>
                  {!t.is_current && <Button size="sm" variant="outline" onClick={() => setCurrent.mutate(t.id)} disabled={setCurrent.isPending}>Make current</Button>}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Brand presets (save / apply whole school identities)
function BrandPresets() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const { data: current } = useQuery({
    queryKey: ['school_settings'],
    queryFn: async () => { const { data, error } = await supabase.from('school_settings').select('*').single(); if (error) throw error; return data as SchoolSettings; },
  });
  const { data: presets = [], isLoading } = useQuery({
    queryKey: ['brand_presets'],
    queryFn: async () => { const { data, error } = await supabase.from('brand_presets').select('*').order('created_at', { ascending: false }); if (error) throw error; return (data ?? []) as Preset[]; },
  });
  const refreshBrand = () => { ['school_settings', 'branding', 'brand_presets'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); };
  const saveCurrent = useMutation({
    mutationFn: async () => {
      if (!current) throw new Error('Settings are still loading.');
      if (name.trim().length < 2) throw new Error('Give the preset a name.');
      const { error } = await supabase.from('brand_presets').insert({ name: name.trim(), school_name: current.school_name, short_name: current.short_name, motto: current.motto, address: current.address,
        phone: current.phone, email: current.email, website: current.website, principal_name: current.principal_name, primary_color: current.primary_color,
        logo_path: current.logo_path, login_background_path: current.login_background_path, principal_signature_path: current.principal_signature_path });
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Preset saved.'); setName(''); refreshBrand(); }, onError: (e) => toast.error(errMsg(e)),
  });
  const apply = useMutation({
    mutationFn: async (p: Preset) => {
      const { error } = await supabase.from('school_settings').update({ school_name: p.school_name, short_name: p.short_name, motto: p.motto, address: p.address, phone: p.phone, email: p.email, website: p.website,
        principal_name: p.principal_name, primary_color: p.primary_color, logo_path: p.logo_path, login_background_path: p.login_background_path, principal_signature_path: p.principal_signature_path }).eq('id', true);
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Preset applied. The portal now shows this school.'); refreshBrand(); }, onError: (e) => toast.error(errMsg(e)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from('brand_presets').delete().eq('id', id); if (error) throw error; },
    onSuccess: () => { toast.success('Preset deleted.'); refreshBrand(); }, onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Save the current look as a preset</CardTitle><CardDescription>Handy for demos: set up School A, save it, set up School B, save it, then switch with one click.</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="space-y-2 min-w-64"><Label htmlFor="preset_name">Preset name</Label><Input id="preset_name" placeholder="e.g. Alpha College demo" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <Button onClick={() => saveCurrent.mutate()} disabled={saveCurrent.isPending}>{saveCurrent.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save preset</Button>
        </CardContent>
      </Card>
      {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : presets.length === 0 ? <p className="text-sm text-muted-foreground">No presets saved yet.</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          {presets.map((p) => {
            const active = current && current.school_name === p.school_name && current.logo_path === p.logo_path && current.primary_color === p.primary_color;
            const logo = brandingUrl(p.logo_path);
            return (
              <Card key={p.id}><CardContent className="p-4 flex items-center gap-4">
                <div className="w-14 h-14 rounded-lg border flex items-center justify-center overflow-hidden shrink-0" style={{ borderColor: p.primary_color ?? undefined }}>
                  {logo ? <img src={logo} alt="" className="max-w-full max-h-full object-contain" /> : <span className="text-xs text-muted-foreground">No logo</span>}</div>
                <div className="min-w-0 flex-1"><div className="font-semibold truncate">{p.name}</div><div className="text-sm text-muted-foreground truncate">{p.school_name}</div>
                  <div className="flex items-center gap-2 mt-1">{p.primary_color && <span className="inline-block w-4 h-4 rounded-full border" style={{ background: p.primary_color }} />}{active && <Badge>In use</Badge>}</div></div>
                <div className="flex flex-col gap-2">
                  <Button size="sm" onClick={() => apply.mutate(p)} disabled={apply.isPending || !!active}>Apply</Button>
                  <Button size="sm" variant="ghost" onClick={() => { if (confirm(`Delete the preset "${p.name}"?`)) remove.mutate(p.id); }}><Trash2 className="w-4 h-4" /></Button>
                </div>
              </CardContent></Card>);
          })}
        </div>)}
      <p className="text-xs text-muted-foreground">Presets only change the school identity (name, logo, colour, contacts, signature). Students, results and fees are not affected.</p>
    </div>
  );
}

// ---------------------------------------------------------------- Page
export default function AdminSettings() {
  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Settings" subtitle="School identity, branding, result structure and academic calendar" />
        <Tabs defaultValue="school" className="space-y-4">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="school">School details</TabsTrigger>
            <TabsTrigger value="branding">Logo &amp; login background</TabsTrigger>
            <TabsTrigger value="assessment">Assessment structure</TabsTrigger>
            <TabsTrigger value="calendar">Academic calendar</TabsTrigger>
            <TabsTrigger value="presets">Brand presets</TabsTrigger>
            <TabsTrigger value="account">My account</TabsTrigger>
          </TabsList>
          <TabsContent value="school"><SchoolDetails /></TabsContent>
          <TabsContent value="branding"><Branding /></TabsContent>
          <TabsContent value="assessment"><AssessmentStructure /></TabsContent>
          <TabsContent value="calendar"><Calendar /></TabsContent>
          <TabsContent value="presets"><BrandPresets /></TabsContent>
          <TabsContent value="account">
            <Card><CardHeader><CardTitle>My account</CardTitle><CardDescription>Change your own password.</CardDescription></CardHeader>
              <CardContent><Link href="/change-password"><Button variant="outline">Change my password</Button></Link></CardContent></Card>
          </TabsContent>
        </Tabs>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
