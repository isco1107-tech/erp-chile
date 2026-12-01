'use client';

import { usePathname } from 'next/navigation';
import { HelpCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getModuleKeyForPath } from './tutorial-routes';
import { TUTORIAL_CONTENT } from './tutorial-content';
import { TUTORIAL_REOPEN_EVENT } from './ModuleTutorial';
import { useT } from '@/components/i18n/I18nProvider';

/**
 * Botón "Cómo usar" del header del dashboard: reabre a mano el tutorial del
 * módulo en el que estás, sin importar si ya lo viste antes. Se autooculta en
 * cualquier ruta sin tutorial registrado (ej. Configuración > Perfil, Manual
 * de Usuario) — un solo mount en el layout, ninguna página necesita
 * importarlo.
 */
export default function HowToUseButton() {
  const pathname = usePathname();
  const t = useT();
  const moduleKey = getModuleKeyForPath(pathname);
  if (!moduleKey || !TUTORIAL_CONTENT[moduleKey]) return null;

  function handleClick() {
    window.dispatchEvent(new CustomEvent(TUTORIAL_REOPEN_EVENT, { detail: { moduleKey } }));
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="min-h-11 min-w-11 gap-1.5 px-2 text-muted-foreground"
      aria-label={t('shell.howToUse')}
      data-tutorial="module-help-button"
      onClick={handleClick}
    >
      <HelpCircle className="size-4" aria-hidden="true" />
      <span className="hidden sm:inline">{t('shell.howToUse')}</span>
    </Button>
  );
}
