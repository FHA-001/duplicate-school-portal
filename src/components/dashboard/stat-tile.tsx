import { Link } from 'wouter';
import { Card, CardContent } from '@/components/ui/card';

export function StatTile({ icon: Icon, label, value, href, tone }: { icon: any; label: string; value: string | number; href?: string; tone?: 'warn' | 'good' }) {
  const body = (
    <Card className={href ? 'hover:bg-muted/50 cursor-pointer transition-colors' : ''}>
      <CardContent className="p-5 flex items-center gap-4">
        <div className={`rounded-lg p-3 ${tone === 'warn' ? 'bg-amber-100 text-amber-700' : tone === 'good' ? 'bg-green-100 text-green-700' : 'bg-primary/10 text-primary'}`}><Icon className="w-5 h-5" /></div>
        <div className="min-w-0"><div className="text-2xl font-bold truncate">{value}</div><div className="text-sm text-muted-foreground">{label}</div></div>
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}
