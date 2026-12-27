'use client';

import { useRef, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { ChoiceGroup } from '@/components/web-sites/fields';
import { StarMark } from '@/components/public/pageant/FestivalStage';
import {
  changePageantLook,
  FESTIVAL_COLORS,
  PAGEANT_LOOK_INFO,
  PAGEANT_LOOKS,
  type PageantHeroVisual,
  type PageantLook,
  type PageantLookPaint,
} from '@/lib/events/pageant-look';
import { PAGEANT_MOTION_INFO, PAGEANT_MOTIONS, type PageantMotion } from '@/lib/events/pageant-motion';
import {
  PAGEANT_COVER_FOCUS_INFO,
  PAGEANT_COVER_FOCUSES,
  PAGEANT_FOCUS_INFO,
  PAGEANT_FOCUSES,
  type PageantCoverFocus,
  type PageantFocus,
} from '@/lib/events/pageant-convocatoria';
import type { PageantSiteDesign } from '@/lib/events/pageant-site-design';
import type { SiteFormValues } from './site-editor/site-draft';

/**
 * «Estilo del sitio»: el lenguaje visual completo del micrositio (composición de
 * la portada, letra, fondos y formas). Lo comparten el formulario de «Sitio
 * público» y el editor visual. Cada estilo trae sus colores y su letra: al
 * cambiar de uno a otro vuelven a los del estilo elegido, y si la persona
 * regresa sin haber salido de la pantalla recupera los que tenía.
 */

function GalaPreview() {
  return (
    <span className="flex h-24 flex-col items-center justify-center gap-1 rounded-md" style={{ background: 'radial-gradient(90% 90% at 50% 0%, #1b2454, #070a1c 75%)', color: '#f5f1e8' }} aria-hidden="true">
      <span className="text-[9px] uppercase tracking-[0.4em]">Miss</span>
      <span className="text-2xl leading-none" style={{ color: '#e9d2a0', fontFamily: 'Georgia, serif' }}>
        Certamen
      </span>
      <span className="mt-1 h-3 w-16 rounded-full" style={{ background: 'linear-gradient(120deg, #f7ecd2, #a8823f)' }} />
    </span>
  );
}

function FestivalPreview() {
  const { night, night3, text, accent, spark } = FESTIVAL_COLORS;
  return (
    <span className="@container relative flex h-24 items-center overflow-hidden rounded-md px-3" style={{ background: `radial-gradient(70% 110% at 82% 45%, ${night3}, ${night} 78%)`, color: text }} aria-hidden="true">
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[9px] uppercase tracking-[0.3em]">Miss</span>
        <span className="text-lg font-extrabold leading-none tracking-tight">CERTAMEN</span>
        <span className="text-lg font-extrabold leading-none tracking-tight" style={{ color: accent }}>
          2027
        </span>
        <span className="mt-1 h-3 w-12 rounded-[3px]" style={{ background: spark }} />
      </span>
      <span className="absolute right-2 bottom-2 @[12rem]:right-3 @[12rem]:bottom-5" style={{ color: accent }}>
        <StarMark className="size-10 @[12rem]:size-14" />
      </span>
    </span>
  );
}

const PREVIEWS: Record<PageantLook, () => ReactNode> = { gala: GalaPreview, festival: FestivalPreview };

export function SiteLookPicker({
  values,
  onChange,
  disabled,
}: {
  values: Pick<SiteFormValues, 'publicSiteDesign' | 'publicPalette' | 'publicTypography' | 'coverImageUrl'>;
  onChange: (patch: Partial<SiteFormValues>) => void;
  disabled: boolean;
}) {
  const design = values.publicSiteDesign;
  const { look, heroVisual, motion, focus, coverFocus } = design.options;
  const convocatoria = focus === 'convocatoria';
  // La foto de portada solo se ve con «Gala» o, en «Festival», si es la protagonista.
  const coverShown = Boolean(values.coverImageUrl) && (look !== 'festival' || heroVisual === 'cover');
  // Colores y letra que tenía cada estilo mientras esta pantalla sigue abierta.
  const kept = useRef<Partial<Record<PageantLook, PageantLookPaint>>>({});
  const setOptions = (options: Partial<PageantSiteDesign['options']>): PageantSiteDesign => ({ ...design, options: { ...design.options, ...options } });

  function choose(next: PageantLook) {
    if (next === look) return;
    const change = changePageantLook(kept.current, look, next, { palette: values.publicPalette, typography: values.publicTypography, motion });
    kept.current = change.kept;
    onChange({ publicSiteDesign: setOptions({ look: next, motion: change.paint.motion }), publicPalette: change.paint.palette, publicTypography: change.paint.typography });
  }

  return (
    <section className="@container space-y-4 rounded-lg border border-border bg-card p-5 shadow-card">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Sparkles className="size-4" aria-hidden="true" />
          Estilo del sitio
        </h2>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          Cambia la portada, la letra y los fondos de todo el sitio de una vez. Tus textos, fotos y secciones quedan igual.
        </p>
      </div>
      <ChoiceGroup<PageantLook>
        label="Estilo"
        hint="Cada estilo trae sus colores, su letra y su movimiento: al cambiarlo se usan los suyos, y puedes ajustarlos."
        value={look}
        columns={2}
        disabled={disabled}
        onChange={choose}
        options={PAGEANT_LOOKS.map((value) => {
          const Preview = PREVIEWS[value];
          return { value, ...PAGEANT_LOOK_INFO[value], preview: <Preview /> };
        })}
      />
      <ChoiceGroup<PageantFocus>
        label="Enfoque de la página"
        hint="«Convocatoria» ordena la página para postular: requisitos, formulario y preguntas primero, sin animaciones. Puedes volver a «El certamen» cuando quieras."
        value={focus}
        columns={2}
        disabled={disabled}
        onChange={(next) => onChange({ publicSiteDesign: setOptions({ focus: next }) })}
        options={PAGEANT_FOCUSES.map((value) => ({ value, ...PAGEANT_FOCUS_INFO[value] }))}
      />
      {look === 'festival' && (
        <ChoiceGroup<PageantHeroVisual>
          label="Protagonista de la portada"
          hint={heroVisual === 'cover' && !values.coverImageUrl ? 'Todavía no hay imagen de portada: mientras no subas una, se ve la estrella.' : undefined}
          value={heroVisual}
          columns={2}
          disabled={disabled}
          onChange={(next) => onChange({ publicSiteDesign: setOptions({ heroVisual: next }) })}
          options={[
            { value: 'star', label: 'Estrella con corona', description: convocatoria ? 'Portada con el nombre y el símbolo.' : 'Neón animado con cintas de luz.' },
            { value: 'cover', label: 'Imagen de portada', description: convocatoria ? 'Tu foto de campaña junto al nombre.' : 'Tu foto o afiche a pantalla completa.' },
          ]}
        />
      )}
      {convocatoria && coverShown && (
        <ChoiceGroup<PageantCoverFocus>
          label="Encuadre de la foto de portada"
          hint="Qué parte se conserva cuando la foto se recorta: elige la que deje la cara con espacio."
          value={coverFocus}
          columns={4}
          disabled={disabled}
          onChange={(next) => onChange({ publicSiteDesign: setOptions({ coverFocus: next }) })}
          options={PAGEANT_COVER_FOCUSES.map((value) => ({ value, label: PAGEANT_COVER_FOCUS_INFO[value].label }))}
        />
      )}
      {convocatoria ? (
        <p className="text-xs text-muted-foreground">La página de convocatoria no tiene animaciones: el movimiento se elige con el enfoque «El certamen».</p>
      ) : (
        <ChoiceGroup<PageantMotion>
          label="Movimiento"
          hint={motion === 'show' ? 'Al editar, el sitio se muestra quieto. Para ver el movimiento, guarda y abre la página. Quien pidió «reducir movimiento» en su equipo la ve quieta.' : undefined}
          value={motion}
          columns={2}
          disabled={disabled}
          onChange={(next) => onChange({ publicSiteDesign: setOptions({ motion: next }) })}
          options={PAGEANT_MOTIONS.map((value) => ({ value, ...PAGEANT_MOTION_INFO[value] }))}
        />
      )}
    </section>
  );
}
