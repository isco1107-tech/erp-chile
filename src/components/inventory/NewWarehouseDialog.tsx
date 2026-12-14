'use client';

import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createWarehouseAction } from '@/modules/inventory/actions/inventory.actions';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

/**
 * Bodega nueva: nombre, código corto y dirección opcional. El cupo del plan
 * (Multibodega) lo revisa el servidor y su mensaje se muestra tal cual.
 */
export default function NewWarehouseDialog({ open, onClose, onCreated }: Props) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setName('');
    setCode('');
    setAddress('');
    setError(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (name.trim().length < 2) return setError('Escribe el nombre de la bodega (al menos 2 letras).');
    if (!code.trim()) return setError('Escribe un código corto para la bodega (por ejemplo, SUC1).');
    setSaving(true);
    setError(null);
    try {
      const result = await createWarehouseAction({ name: name.trim(), code: code.trim(), address: address.trim() || undefined });
      if (!result.success) {
        setError(result.error);
        return;
      }
      toast.success(`Bodega «${result.data.name}» creada`);
      reset();
      onCreated();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) { reset(); onClose(); } }}>
      <DialogContent className="max-w-md">
        <form onSubmit={handleSubmit} noValidate>
          <DialogHeader>
            <DialogTitle>Nueva bodega</DialogTitle>
            <DialogDescription>Cada bodega lleva su propio stock y su kardex. Los traslados entre bodegas se hacen con «Ajuste de Stock / Entrada Directa».</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="warehouse-name">Nombre</Label>
              <Input id="warehouse-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej.: Sucursal Providencia" autoComplete="off" autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="warehouse-code">Código</Label>
              <Input id="warehouse-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="Ej.: SUC1" autoComplete="off" maxLength={20} className="uppercase" />
              <p className="text-xs text-muted-foreground">Corto y único: aparece en traslados, etiquetas y reportes.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="warehouse-address">
                Dirección <span className="font-normal text-muted-foreground">(opcional)</span>
              </Label>
              <Input id="warehouse-address" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Calle, número y comuna" autoComplete="off" />
            </div>
            {error && (
              <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { reset(); onClose(); }}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Creando…' : 'Crear bodega'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
