import type { NavGroup } from '@/lib/navigation/workspace-nav';
import type { Messages } from './types';

/**
 * Traduce el menú al idioma de la persona SIN tocar el registro: el `id` y el
 * `href` siguen iguales (lo que la empresa apaga se guarda por `id`) y el
 * nombre en español pasa a ser una palabra clave más, para que la búsqueda ⌘K
 * encuentre el módulo por cualquiera de los dos nombres.
 */
export function translateNav(groups: NavGroup[], messages: Pick<Messages, 'navGroups' | 'navLinks'>): NavGroup[] {
  return groups.map((group) => ({
    ...group,
    label: messages.navGroups[group.label] || group.label,
    links: group.links.map((link) => {
      const label = messages.navLinks[link.id];
      if (!label || label === link.label) return link;
      return { ...link, label, keywords: [...(link.keywords ?? []), link.label.toLowerCase()] };
    }),
  }));
}
