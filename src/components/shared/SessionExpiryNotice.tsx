'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { sessionExpiryPlan, SESSION_WARNING_MINUTES } from '@/lib/auth/session-expiry';
import { useI18n } from '@/components/i18n/I18nProvider';

/**
 * Avisa antes de que la sesión de 8 horas se cierre y, al cerrarse, ofrece
 * volver a ingresar. Antes la sesión vencía en silencio y la siguiente acción
 * solo decía «Sesión inválida o expirada», con el formulario a medio llenar.
 */
export default function SessionExpiryNotice({ expiresAt }: { expiresAt: number | null }) {
  const router = useRouter();
  const { t, formatDate } = useI18n();

  useEffect(() => {
    if (!expiresAt) return;
    const { warnInMs, expireInMs } = sessionExpiryPlan(expiresAt, Date.now());
    const timers: number[] = [];
    if (expireInMs > 0) {
      timers.push(
        window.setTimeout(() => {
          toast.warning(t('session.warnTitle', { time: formatDate(expiresAt, { hour: '2-digit', minute: '2-digit' }) }), {
            id: 'session-expiry',
            description: t('session.warnDescription', { minutes: SESSION_WARNING_MINUTES }),
            duration: Infinity,
          });
        }, warnInMs)
      );
    }
    timers.push(
      window.setTimeout(() => {
        toast.error(t('session.endedTitle'), {
          id: 'session-expiry',
          description: t('session.endedDescription'),
          duration: Infinity,
          action: { label: t('session.signInAgain'), onClick: () => router.push('/login') },
        });
      }, expireInMs)
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [expiresAt, router, t, formatDate]);

  return null;
}
