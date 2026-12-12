"use client";

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { captureException } from '@/lib/observability';
import { cn } from '@/lib/utils';
import { useT } from '@/components/i18n/I18nProvider';

/**
 * `variant="icon"`: botón discreto para la barra lateral (junto al nombre del
 * usuario). Antes era un botón rojo sólido siempre visible, que competía con
 * la navegación por atención para una acción que se usa una vez al día.
 */
export default function LogoutButton({ variant = 'text', className, destination = '/login' }: { variant?: 'text' | 'icon'; className?: string; destination?: '/login' | '/pos/ingresar' | '/control/ingresar' | '/aula/ingresar' | '/puerta/ingresar' }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const t = useT();

  async function handleLogout() {
    if (document.querySelector('[data-pos-pending="true"]')) {
      toast.warning(t('shell.logoutPendingCashier'));
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/auth/signout', { method: 'POST' });
      if (!response.ok) throw new Error('No se pudo cerrar la sesión');
      router.push(destination);
      router.refresh();
    } catch (e) {
      toast.error(t('shell.logoutFailed'));
      captureException(e, { module: 'auth', extra: { reason: 'logout-button' } });
    } finally {
      setLoading(false);
    }
  }

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={handleLogout}
        disabled={loading}
        aria-label={t('shell.logout')}
        title={t('shell.logout')}
        className={cn(
          'flex size-11 shrink-0 items-center justify-center rounded-lg text-sidebar-foreground transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-2 focus-visible:outline-sidebar-ring disabled:opacity-50',
          className
        )}
      >
        <LogOut className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      className={cn('min-h-11 rounded-xl px-3 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50', className)}
    >
      {loading ? t('shell.loggingOut') : t('shell.logout')}
    </button>
  );
}
