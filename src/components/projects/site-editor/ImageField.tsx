'use client';

import { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/** Una imagen del sitio: miniatura, subir o cambiar y quitar. `logo`: se ve entero y sobre fondo oscuro, como en el sitio. */
export function ImageField({
  label,
  url,
  hint,
  disabled,
  onUpload,
  onClear,
  shape = 'square',
}: {
  label: string;
  url: string;
  hint: string;
  disabled: boolean;
  onUpload: (file: File) => Promise<void>;
  onClear: () => void;
  shape?: 'square' | 'round' | 'logo';
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex items-center gap-3">
        <div className={cn('size-16 shrink-0 overflow-hidden border border-border', shape === 'round' ? 'rounded-full' : 'rounded-md', shape === 'logo' && url ? 'bg-foreground p-1' : 'bg-muted')}>
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="" className={cn('size-full', shape === 'logo' ? 'object-contain' : 'object-cover')} />
          ) : (
            <span className="grid size-full place-items-center text-[10px] text-muted-foreground">Sin imagen</span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              setBusy(true);
              try {
                await onUpload(file);
              } finally {
                setBusy(false);
                if (fileRef.current) fileRef.current.value = '';
              }
            }}
          />
          <Button type="button" size="sm" variant="outline" disabled={disabled || busy} onClick={() => fileRef.current?.click()}>
            <ImagePlus aria-hidden="true" />
            {busy ? 'Subiendo…' : url ? 'Cambiar' : 'Subir'}
          </Button>
          {url && (
            <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={onClear}>
              Quitar
            </Button>
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
