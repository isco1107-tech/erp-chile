'use client';

import { useState } from 'react';
import { productInitials, productTone } from '@/lib/pos/catalog';
import { cn } from '@/lib/utils';

const TONES = {
  1: 'bg-chart-1/15 text-chart-1',
  2: 'bg-chart-2/15 text-chart-2',
  3: 'bg-chart-3/15 text-chart-3',
  4: 'bg-chart-4/15 text-chart-4',
  5: 'bg-chart-5/15 text-chart-5',
  6: 'bg-chart-6/15 text-chart-6',
} as const;

/**
 * Foto del producto o, si no tiene (o no carga), un cuadro con sus iniciales
 * en un color estable. Decorativa: el nombre siempre va escrito al lado.
 * `fit="contain"` muestra el producto completo (tarjetas grandes del
 * catálogo); `cover` llena el cuadro (miniaturas pequeñas).
 */
export default function ProductThumb({ id, name, imageUrl, className, textClassName, fit = 'cover' }: { id: string; name: string; imageUrl: string | null; className?: string; textClassName?: string; fit?: 'cover' | 'contain' }) {
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = Boolean(imageUrl) && failed !== imageUrl;
  return (
    <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center overflow-hidden', showImage ? (fit === 'contain' ? 'bg-card' : 'bg-muted') : TONES[productTone(id)], className)}>
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl ?? undefined} alt="" loading="lazy" decoding="async" className={cn('size-full', fit === 'contain' ? 'object-contain p-2' : 'object-cover')} onError={() => setFailed(imageUrl)} />
      ) : (
        <span className={cn('font-semibold tracking-tight select-none', textClassName)}>{productInitials(name)}</span>
      )}
    </span>
  );
}
