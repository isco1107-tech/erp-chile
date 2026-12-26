'use client';

import { useId } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TextField } from '@/components/web-sites/fields';
import { hostEventDates, hostEventProblem, PAGEANT_HOST_EVENT_LIMITS, type PageantHostEvent } from '@/lib/events/pageant-host-event';

/**
 * «Evento anfitrión»: el festival o la fiesta de la que sale la reina. Lo
 * comparten el formulario de «Sitio público» y la sección «Portada» del editor
 * visual (los dos editan el mismo borrador).
 */
export function HostEventFields({ value, onChange, disabled }: { value: PageantHostEvent; onChange: (event: PageantHostEvent) => void; disabled: boolean }) {
  const id = useId();
  const set = (patch: Partial<PageantHostEvent>) => onChange({ ...value, ...patch });
  const problem = hostEventProblem(value);
  const dates = hostEventDates(value.startsOn, value.endsOn);
  return (
    <div className="@container space-y-3">
      <TextField label="Nombre del evento" value={value.name} max={PAGEANT_HOST_EVENT_LIMITS.name} placeholder="Festival de la Canción" disabled={disabled} onChange={(name) => set({ name })} />
      <div className="grid gap-3 @sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-start`}>Primer día</Label>
          <Input id={`${id}-start`} type="date" value={value.startsOn} disabled={disabled} onChange={(event) => set({ startsOn: event.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-end`}>Último día (opcional)</Label>
          <Input id={`${id}-end`} type="date" value={value.endsOn} min={value.startsOn || undefined} disabled={disabled} onChange={(event) => set({ endsOn: event.target.value })} />
        </div>
      </div>
      <TextField label="Lugar" value={value.venue} max={PAGEANT_HOST_EVENT_LIMITS.venue} placeholder="Estadio, teatro o plaza" disabled={disabled} onChange={(venue) => set({ venue })} />
      <div className="grid gap-3 @md:grid-cols-2">
        <TextField label="Sitio web" value={value.href} max={PAGEANT_HOST_EVENT_LIMITS.href} placeholder="festival.cl" disabled={disabled} onChange={(href) => set({ href })} />
        <TextField label="Instagram" value={value.instagram} max={PAGEANT_HOST_EVENT_LIMITS.instagram} placeholder="@cuenta" disabled={disabled} onChange={(instagram) => set({ instagram })} />
      </div>
      <p className={problem ? 'text-xs text-danger' : 'text-xs text-muted-foreground'} role={problem ? 'alert' : undefined}>
        {problem ?? (value.name.trim() ? `Bajo la portada se verá «${value.name.trim()}»${dates ? `, ${dates}, con los días que faltan` : ''}.` : 'Déjalo vacío si el certamen no es parte de otro evento: la franja no aparece.')}
      </p>
    </div>
  );
}
