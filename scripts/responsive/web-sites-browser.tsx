import { createRoot } from 'react-dom/client';
import AetherBadge from '@/components/shared/AetherBadge';
import SiteRenderer from '@/components/web-sites/SiteRenderer';
import { WEB_SITE_FIXTURES } from './web-sites-fixtures';

/** Monta un sitio de pruebas EN el navegador, para que corran los componentes interactivos reales (carrusel, pestañas, cinta, comparador). */
declare global {
  interface Window {
    mountWebSite: (name: string) => void;
    webSiteFixtures: () => string[];
  }
}

window.webSiteFixtures = () => Object.keys(WEB_SITE_FIXTURES);

window.mountWebSite = (name: string) => {
  const fixture = WEB_SITE_FIXTURES[name];
  if (!fixture) throw new Error(`No existe el caso "${name}"`);
  const host = document.getElementById('root');
  if (!host) throw new Error('Falta #root');
  // La etiqueta de la plataforma va después del sitio, como en `src/app/layout.tsx`: flota sobre lo que ve quien visita.
  createRoot(host).render(
    <>
      <SiteRenderer name={fixture.name} logoUrl="https://img.test/logo.svg" theme={fixture.theme} document={fixture.document} pageId={fixture.pageId} slug="pruebas" mode="public" />
      <AetherBadge />
    </>
  );
};
