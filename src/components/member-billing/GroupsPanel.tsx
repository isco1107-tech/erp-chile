'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useConfirm } from '@/components/ui/confirm-provider';
import { createGroupAction, deleteGroupAction, updateGroupAction } from '@/modules/member-billing/actions/member-billing.actions';
import type { GroupRow } from '@/modules/member-billing/services/member-billing.service';

/** Crear, renombrar y borrar grupos (curso, sede, categoría…). */
export default function GroupsPanel({ groups, onClose }: { groups: GroupRow[]; onClose: () => void }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, startTransition] = useTransition();
  const [form, setForm] = useState({ name: '', description: '' });
  const [editing, setEditing] = useState<{ id: string; name: string; description: string } | null>(null);

  const run = (fn: () => Promise<{ success: boolean; error?: string; message?: string }>, after?: () => void) =>
    startTransition(async () => {
      const result = await fn();
      if (!result.success) return void toast.error(result.error ?? 'No se pudo completar');
      if (result.message) toast.success(result.message);
      after?.();
      router.refresh();
    });

  return (
    <section className="space-y-4 rounded-xl border border-border p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Grupos</h2>
          <p className="text-sm text-muted-foreground">Ordena a las personas por curso, sede o categoría para filtrar la lista y los reportes. Cada persona está en un grupo o en ninguno.</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>Cerrar</Button>
      </div>

      <form
        className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => createGroupAction({ name: form.name, description: form.description || undefined }), () => setForm({ name: '', description: '' }));
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="g-name">Nombre del grupo</Label>
          <Input id="g-name" required maxLength={60} placeholder="Ej.: Sub-12, Sede Ñuñoa, Plan adulto" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="g-desc">Descripción (opcional)</Label>
          <Input id="g-desc" maxLength={200} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
        <Button type="submit" disabled={busy}>Crear grupo</Button>
      </form>

      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay grupos. También se crean solos al importar personas desde Excel con la columna «Grupo».</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5 font-medium">Grupo</th>
                <th className="px-2 py-1.5 font-medium">Descripción</th>
                <th className="px-2 py-1.5 text-right font-medium">Personas activas</th>
                <th className="px-2 py-1.5" />
              </tr>
            </thead>
            <tbody>
              {groups.map((g) =>
                editing?.id === g.id ? (
                  <tr key={g.id} className="border-t border-border">
                    <td className="px-2 py-1.5">
                      <Input aria-label="Nombre del grupo" maxLength={60} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                    </td>
                    <td className="px-2 py-1.5">
                      <Input aria-label="Descripción del grupo" maxLength={200} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{g.activePeople}</td>
                    <td className="px-2 py-1.5 text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" disabled={busy} onClick={() => run(() => updateGroupAction(g.id, { name: editing.name, description: editing.description || undefined }), () => setEditing(null))}>Guardar</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr key={g.id} className="border-t border-border">
                    <td className="px-2 py-1.5 font-medium">{g.name}</td>
                    <td className="px-2 py-1.5 text-muted-foreground">{g.description ?? '—'}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{g.activePeople}</td>
                    <td className="px-2 py-1.5 text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="outline" onClick={() => setEditing({ id: g.id, name: g.name, description: g.description ?? '' })}>Renombrar</Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={async () => {
                            const ok = await confirm({
                              title: `¿Eliminar el grupo «${g.name}»?`,
                              description: g.totalPeople > 0 ? `Sus ${g.totalPeople} ${g.totalPeople === 1 ? 'persona queda' : 'personas quedan'} sin grupo. No se borra a nadie ni sus cobros.` : 'No tiene personas.',
                            });
                            if (ok) run(() => deleteGroupAction(g.id));
                          }}
                        >
                          Eliminar
                        </Button>
                      </div>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
