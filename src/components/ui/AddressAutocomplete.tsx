'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useT } from '@/components/i18n/I18nProvider';
import { cn } from '@/lib/utils';
import type { PlaceDetails, PlaceSuggestion } from '@/lib/places/google-places';

interface Props {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Dirección elegida de una sugerencia, ya separada en los campos del ERP. */
  onSelect: (place: PlaceDetails) => void;
  /** ISO del país donde buscar; `'any'` busca en todo el mundo; sin él, el país de la empresa. */
  country?: string;
  className?: string;
}

function newSessionToken(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Campo de dirección con sugerencias de Google Places. Siempre se puede
 * escribir a mano: si el servidor no tiene llave (`configured: false`) o
 * Google no responde, se comporta como un campo de texto común.
 */
export function AddressAutocomplete({ id, value, onChange, onSelect, country, className }: Props) {
  const t = useT();
  const listId = useId();
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<'idle' | 'empty' | 'failed'>('idle');
  const [configured, setConfigured] = useState(true);
  const [typed, setTyped] = useState(false);
  const sessionRef = useRef<string>(newSessionToken());

  // Una consulta vacía no llega a Google: solo dice si el buscador está configurado.
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/places/autocomplete?q=', { signal: controller.signal })
      .then((response) => response.json() as Promise<{ configured?: boolean }>)
      .then((body) => {
        if (body.configured === false) setConfigured(false);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const query = value.trim();
    if (!configured || !typed || query.length < 3) {
      setSuggestions([]);
      setStatus('idle');
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ q: query, session: sessionRef.current });
        if (country) params.set('country', country);
        const response = await fetch(`/api/places/autocomplete?${params}`, { signal: controller.signal });
        const body = (await response.json()) as { success: boolean; configured?: boolean; suggestions?: PlaceSuggestion[] };
        if (!body.success) {
          setSuggestions([]);
          setStatus('failed');
          return;
        }
        if (body.configured === false) {
          setConfigured(false);
          return;
        }
        const list = body.suggestions ?? [];
        setSuggestions(list);
        setActive(0);
        setStatus(list.length === 0 ? 'empty' : 'idle');
        setOpen(true);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setStatus('failed');
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [value, configured, typed, country]);

  async function choose(suggestion: PlaceSuggestion) {
    setOpen(false);
    setTyped(false);
    setSuggestions([]);
    try {
      const params = new URLSearchParams({ placeId: suggestion.placeId, session: sessionRef.current });
      const response = await fetch(`/api/places/details?${params}`);
      const body = (await response.json()) as { success: boolean; place?: PlaceDetails | null };
      if (body.success && body.place) onSelect(body.place);
      else setStatus('failed');
    } catch {
      setStatus('failed');
    } finally {
      // Google cobra por sesión: una sesión termina al pedir el detalle.
      sessionRef.current = newSessionToken();
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || suggestions.length === 0 || event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, suggestions.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      void choose(suggestions[active]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  }

  const showList = configured && open && suggestions.length > 0;

  return (
    <div className={cn('relative', className)}>
      <Input
        id={id}
        value={value}
        autoComplete="off"
        role={configured ? 'combobox' : undefined}
        aria-autocomplete={configured ? 'list' : undefined}
        aria-expanded={configured ? showList : undefined}
        aria-controls={configured ? listId : undefined}
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        placeholder={configured ? t('address.searchPlaceholder') : undefined}
        onChange={(event) => {
          setTyped(true);
          onChange(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        onFocus={() => suggestions.length > 0 && setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
      />
      {showList && (
        <div id={listId} role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
          {suggestions.map((suggestion, index) => (
            <div
              key={suggestion.placeId}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => {
                event.preventDefault();
                void choose(suggestion);
              }}
              onMouseMove={() => setActive(index)}
              className={cn('flex cursor-pointer items-start gap-2 px-3 py-2 text-sm', index === active ? 'bg-accent text-accent-foreground' : 'text-foreground')}
            >
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{suggestion.main}</span>
                {suggestion.secondary && <span className="block truncate text-xs text-muted-foreground">{suggestion.secondary}</span>}
              </span>
            </div>
          ))}
          <p className="border-t border-border px-3 py-1.5 text-right text-[11px] text-muted-foreground">{t('address.poweredByGoogle')}</p>
        </div>
      )}
      {configured && (
        <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
          {loading ? t('address.searching') : status === 'empty' ? t('address.noResults') : status === 'failed' ? t('address.unavailable') : t('address.searchHint')}
        </p>
      )}
    </div>
  );
}
