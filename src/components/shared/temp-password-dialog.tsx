import { useState } from 'react';
import { Check, Copy, Printer, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export type TempCredentials = { name: string; login: string; password: string; note?: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Shows a one-time temporary password. It is never stored anywhere, so it cannot be shown again. */
export function TempPasswordDialog({ credentials, onClose }: { credentials: TempCredentials | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  if (!credentials) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Login: ${credentials.login}\nTemporary password: ${credentials.password}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: user can select the text */ }
  };

  const print = () => {
    const w = window.open('', '_blank', 'width=480,height=520');
    if (!w) return;
    w.document.write(`<html><head><title>Login details</title></head><body style="font-family:sans-serif;padding:24px">
      <h2 style="margin:0 0 8px">Login details</h2><p style="margin:0 0 16px">${esc(credentials.name)}</p>
      <p>Login: <b style="font-family:monospace;font-size:18px">${esc(credentials.login)}</b></p>
      <p>Temporary password: <b style="font-family:monospace;font-size:18px">${esc(credentials.password)}</b></p>
      <p style="color:#555;font-size:13px">You will be asked to choose a new password the first time you sign in. Keep this slip private.</p>
      </body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };

  return (
    <Dialog open onOpenChange={() => { /* must be closed with the button */ }}>
      <DialogContent className="sm:max-w-md" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{credentials.note ?? 'Temporary password'}</DialogTitle>
          <DialogDescription>{credentials.name}</DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border bg-muted/40 p-4 space-y-3">
          <div><div className="text-xs text-muted-foreground">Login</div><div className="font-mono text-base break-all">{credentials.login}</div></div>
          <div><div className="text-xs text-muted-foreground">Temporary password</div><div className="font-mono text-xl tracking-wider select-all">{credentials.password}</div></div>
        </div>
        <div className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
          <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
          <span>This password is shown only once and is not stored. Copy or print it now and give it to the user privately. They must change it at first sign-in.</span>
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={copy}>{copied ? <Check className="w-4 h-4 mr-2" /> : <Copy className="w-4 h-4 mr-2" />}{copied ? 'Copied' : 'Copy'}</Button>
          <Button variant="outline" onClick={print}><Printer className="w-4 h-4 mr-2" />Print</Button>
          <Button onClick={onClose}>I have saved it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
