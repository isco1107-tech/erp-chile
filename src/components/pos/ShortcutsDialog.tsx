'use client';

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** Atajos del terminal. Debe coincidir con `latestActions` de `PosTerminal` y con el diálogo de cobro. */
export const POS_SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: 'F1', action: 'Ver esta ayuda' },
  { keys: 'F2', action: 'Volver al buscador' },
  { keys: 'F3', action: 'Consultar precio sin agregar' },
  { keys: 'F4', action: 'Cambiar el RUT del cliente' },
  { keys: 'F6', action: 'Poner la venta en espera' },
  { keys: 'F7', action: 'Ver ventas en espera' },
  { keys: 'F8', action: 'Abrir el cajón (con motivo)' },
  { keys: 'F9 o Enter', action: 'Cobrar (Enter con el buscador vacío)' },
  { keys: '3*código', action: 'Agregar 3 unidades de un producto' },
  { keys: 'Esc', action: 'Limpiar el buscador' },
  { keys: 'E · D · C · T', action: 'En el cobro: efectivo, débito, crédito, transferencia' },
  { keys: 'H · O · F', action: 'En el cobro: cheque, otro medio (Mercado Pago, gift card…) y fiado' },
  { keys: 'X', action: 'En el cobro: monto exacto' },
  { keys: 'P', action: 'En el cobro: dividir el pago' },
];

export default function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="theme-saas-light max-w-md">
        <DialogHeader>
          <DialogTitle>Atajos de teclado</DialogTitle>
          <DialogDescription>Para atender la fila sin soltar el lector.</DialogDescription>
        </DialogHeader>
        <dl className="divide-y divide-border text-sm">
          {POS_SHORTCUTS.map((item) => (
            <div key={item.keys} className="flex items-center justify-between gap-3 py-2">
              <dt><kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-semibold">{item.keys}</kbd></dt>
              <dd className="text-right text-muted-foreground">{item.action}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
