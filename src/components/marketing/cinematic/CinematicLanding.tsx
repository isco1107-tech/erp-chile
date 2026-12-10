import type { DesktopRelease } from '../Landing';
import QuoteCart from '../modules/QuoteCart';
import CampaignAttributionTracker from '../CampaignAttributionTracker';
import { getShowcaseCards } from '@/lib/marketing/module-showcase-content';
import Downloads from './Downloads';
import FlowScene from './FlowScene';
import HeroScene from './HeroScene';
import LandingShell from './LandingShell';
import ModulesScene from './ModulesScene';
import ProductScene from './ProductScene';
import { ChileScene, FaqScene, Footer, PlansScene } from './Scenes';
import s from './v2.module.css';

/**
 * Landing cinematográfica (`/`). Componente de servidor: solo el cielo del
 * hero, las pestañas (plataforma y certámenes), el formulario y las descargas
 * envían JavaScript al navegador; el resto llega como HTML.
 *
 * Recorrido compacto (la versión anterior medía ~20 pantallas): hero con
 * foto fija y cielo animado · módulos (recuadros con su página propia y carrito de cotización) ·
 * plataforma · cómo funciona (línea de tiempo) · tributación · planes ·
 * preguntas · descargas · pie con el cierre. Se cotiza desde la vitrina
 * (carrito), sin formulario de demo aparte. El hero mide una pantalla: ya no
 * hay escenas fijas ni video que avance con el scroll. Los certámenes no
 * tienen escena propia: sus módulos están en la vitrina, cada uno con sus
 * pantallas reales.
 */
export default function CinematicLanding({ releases, salesEmail, legalName, legalRut, className }: {
  releases: DesktopRelease[];
  salesEmail: string;
  legalName?: string;
  legalRut?: string;
  className?: string;
}) {
  const quotable = getShowcaseCards().flatMap((card) => (card.quoteId ? [{ id: card.quoteId, title: card.title }] : []));

  return (
    <LandingShell className={className}>
      <CampaignAttributionTracker />
      <HeroScene />
      <ModulesScene />
      <ProductScene />
      <FlowScene />
      <ChileScene />
      <PlansScene />
      <FaqScene salesEmail={salesEmail} />
      <Downloads releases={releases} />
      <Footer salesEmail={salesEmail} legalName={legalName} legalRut={legalRut} />
      {/* Fuera de las secciones: content-visibility no debe contener la barra fija. Siempre a la vista:
          aparece recién cuando la persona marca un módulo, y debe confirmarlo aunque el hero asome arriba. */}
      <QuoteCart modules={quotable} salesEmail={salesEmail} />
    </LandingShell>
  );
}
