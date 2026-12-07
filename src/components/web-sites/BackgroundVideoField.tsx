'use client';

import { useId, useState } from 'react';
import { Check, Film, Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { backgroundVideoSource } from '@/lib/web-sites/urls';
import { cn } from '@/lib/utils';
import { formatBytes, MAX_UPLOAD_BYTES, useEditorAssets } from './editor-shared';

interface BackgroundVideoFieldProps {
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}

/**
 * Video de fondo de una sección: subir un MP4/WebM corto a la biblioteca del
 * sitio (solo en el editor de sitios web), elegir uno ya subido o pegar un
 * enlace de YouTube o Vimeo. Lo valida `backgroundVideoSource`, igual que al
 * pintar; el servidor exige además que un archivo sea de esta empresa.
 */
export function BackgroundVideoField({ value, disabled, onChange }: BackgroundVideoFieldProps) {
  const { videos = [], uploadVideo, readOnly } = useEditorAssets();
  const inputId = useId();
  const linkId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const source = backgroundVideoSource(value);
  const isLink = source !== null && source.kind !== 'file';
  const [link, setLink] = useState(isLink ? value : '');
  const locked = disabled || readOnly || busy;
  const current = videos.find((video) => video.url === value) ?? null;

  async function upload(file: File) {
    if (!uploadVideo) return;
    setError(null);
    if (!/^video\/(mp4|webm)$/.test(file.type)) return setError(`${file.name}: solo se aceptan videos MP4 o WebM.`);
    if (file.size > MAX_UPLOAD_BYTES)
      return setError(
        `${file.name}: pesa ${formatBytes(file.size)} y el máximo es ${formatBytes(MAX_UPLOAD_BYTES)}. Usa un video corto (5 a 15 segundos) y comprimido.`,
      );
    setBusy(true);
    try {
      const outcome = await uploadVideo(file);
      if (outcome.ok) onChange(outcome.asset.url);
      else setError(outcome.error);
    } finally {
      setBusy(false);
    }
  }

  function applyLink(next: string) {
    setLink(next);
    const parsed = backgroundVideoSource(next);
    if (!next.trim()) {
      if (isLink) onChange('');
      setError(null);
    } else if (parsed && parsed.kind !== 'file') {
      onChange(next.trim());
      setError(null);
    } else setError('Pega un enlace de YouTube o de Vimeo (por ejemplo, https://youtu.be/…).');
  }

  return (
    <div role="group" aria-label="Video de fondo" className="space-y-3">
      <div className="flex items-start gap-3">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted">
          {source?.kind === 'file' ? (
            <video src={source.src} className="size-full object-cover" muted playsInline preload="metadata" aria-hidden="true" />
          ) : (
            <Film className="size-6 text-muted-foreground" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-medium">Video de fondo</p>
          <p className="truncate text-xs text-muted-foreground">
            {current
              ? current.fileName
              : source?.kind === 'youtube'
                ? 'Video de YouTube'
                : source?.kind === 'vimeo'
                  ? 'Video de Vimeo'
                  : value
                    ? 'Video que no está en la biblioteca'
                    : 'Sin video'}
          </p>
          <p className="text-xs text-muted-foreground">
            Va mudo, en bucle y sin controles. Lo mejor: un clip de 5 a 15 segundos, horizontal y sin texto encima.
          </p>
        </div>
      </div>

      {uploadVideo ? (
        <div className="space-y-2">
          <label
            htmlFor={inputId}
            className={cn(
              'flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-card px-3 py-3 text-sm font-medium transition-colors hover:bg-muted/60',
              locked && 'pointer-events-none opacity-60',
            )}
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Upload className="size-4" aria-hidden="true" />}
            {busy ? 'Subiendo video…' : `Subir video MP4 o WebM (hasta ${formatBytes(MAX_UPLOAD_BYTES)})`}
          </label>
          <input
            id={inputId}
            type="file"
            accept="video/mp4,video/webm"
            className="sr-only"
            disabled={locked}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
          {videos.length > 0 ? (
            <ul aria-label="Videos ya subidos" className="flex flex-wrap gap-2">
              {videos.map((video) => (
                <li key={video.id}>
                  <Button
                    type="button"
                    size="sm"
                    variant={video.url === value ? 'default' : 'outline'}
                    disabled={locked}
                    aria-pressed={video.url === value}
                    onClick={() => onChange(video.url)}
                  >
                    {video.url === value ? <Check aria-hidden="true" /> : <Film aria-hidden="true" />}
                    <span className="max-w-[10rem] truncate">{video.fileName}</span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor={linkId}>{uploadVideo ? 'O pega un enlace de YouTube o Vimeo' : 'Enlace de YouTube o Vimeo'}</Label>
        <Input id={linkId} value={link} disabled={locked} placeholder="https://youtu.be/…" onChange={(event) => applyLink(event.target.value)} />
        <p className="text-xs text-muted-foreground">Con un enlace, el video lo sirve YouTube o Vimeo; con un archivo subido carga más rápido y sin marcas.</p>
      </div>

      {value ? (
        <Button type="button" size="sm" variant="ghost" disabled={locked} onClick={() => (setLink(''), onChange(''))}>
          Quitar video
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
