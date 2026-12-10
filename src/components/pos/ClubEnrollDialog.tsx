'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { enrollPosCustomerAction } from '@/modules/pos/actions/pos.actions';

interface Props {
  open: boolean;
  rut: string;
  name: string | null;
  spendPerPoint: number;
  /** Texto del consentimiento para ofertas; `null` = la empresa no lo configuró y no se ofrece. */
  consentText: string | null;
  onEnrolled: (result: { memberId: string; points: number; marketingConsent: boolean }) => void;
  onClose: () => void;
}

/**
 * Inscribir al cliente en el club desde la caja. Juntar puntos y recibir
 * ofertas son decisiones distintas: la casilla de ofertas parte SIN marcar y
 * el cajero la marca solo si el cliente dice que sí, tras leerle el texto.
 */
export default function ClubEnrollDialog({ open, rut, name, spendPerPoint, consentText, onEnrolled, onClose }: Props) {
  const { formatBase: formatCurrency } = useMoney();
  const [customerName, setCustomerName] = useState(name ?? '');
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await enrollPosCustomerAction({ rut, name: customerName, email, marketingConsent: consent });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? 'Cliente inscrito en el club');
      onEnrolled({ ...result.data, marketingConsent: consent });
    } catch {
      toast.error('No se pudo inscribir al cliente. Revisa la conexión e inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent className="theme-saas-light max-w-md">
        <DialogHeader>
          <DialogTitle>Inscribir en el club</DialogTitle>
          <DialogDescription>
            RUT {rut}. Junta 1 punto por cada {formatCurrency(spendPerPoint)} de compra desde esta venta.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="club-name">Nombre</Label>
            <Input id="club-name" maxLength={160} value={customerName} disabled={busy} onChange={(event) => setCustomerName(event.target.value)} placeholder="Nombre del cliente (opcional)" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="club-email">Correo</Label>
            <Input id="club-email" type="email" inputMode="email" maxLength={254} value={email} disabled={busy} onChange={(event) => setEmail(event.target.value)} placeholder="Solo si quiere recibir ofertas" />
          </div>
          {consentText ? (
            <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
              <p className="text-xs font-medium text-muted-foreground uppercase">Lee esto al cliente antes de marcar</p>
              <p className="text-sm whitespace-pre-line">{consentText}</p>
              <label className="flex items-start gap-2 text-sm font-medium">
                <input type="checkbox" className="mt-0.5 size-4" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} />
                El cliente acepta recibir ofertas por correo
              </label>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">La empresa aún no configura el texto para pedir permiso de enviar ofertas: el cliente solo junta puntos.</p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button type="button" disabled={busy || (consent && !email.trim())} onClick={() => void submit()}>
            {busy ? 'Inscribiendo…' : 'Inscribir'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
