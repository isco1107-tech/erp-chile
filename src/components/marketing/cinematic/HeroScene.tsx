import Link from 'next/link';
import { getImageProps } from 'next/image';
import { ArrowDown, ArrowUpRight, Building2 } from 'lucide-react';
import { MOBILE_FRAME_QUERY } from './heroSky';
import { HeroSky } from './LiveLayers';
import { frameUrl } from './sequence';
import s from './hero.module.css';

const facts = [
  ['01', 'Opera.', 'Ventas, compras e inventario, conectados.'],
  ['02', 'Controla.', 'Caja, contabilidad y F29 con datos reales.'],
  ['03', 'Decide.', 'Indicadores de toda tu empresa.'],
] as const;

/**
 * La foto fija del hero (el cielo de Atacama, primer cuadro de v1) como
 * `<picture>`: es el LCP. En pantallas angostas va su recorte vertical.
 */
function Poster() {
  const common = { alt: '', fill: true, sizes: '100vw', unoptimized: true } as const;
  const { props: desktop } = getImageProps({ ...common, src: frameUrl(0, 'd', 0), loading: 'eager', fetchPriority: 'high' });
  const { props: { src: mobileSrc } } = getImageProps({ ...common, src: frameUrl(0, 'm', 0) });
  return (
    <picture>
      <source media={MOBILE_FRAME_QUERY} srcSet={mobileSrc} />
      <img {...desktop} alt="" className={s.poster} />
    </picture>
  );
}

/**
 * Hero de la landing (`/`): una imagen fija a pantalla completa y, encima, el
 * cielo animado (constelaciones y sistemas solares, heroSky.ts). Componente de
 * servidor: solo el canvas del cielo envía JavaScript.
 */
export default function HeroScene() {
  return (
    <section id="contenido" className={s.hero} aria-labelledby="hero-title" data-landing-hero>
      <div className={s.media} aria-hidden="true">
        <Poster />
        <HeroSky className={s.sky} />
      </div>

      <div className={s.intro}>
        <div className={s.copy}>
          {/* data-sky-avoid: el cielo animado (heroSky.ts) no dibuja figuras encima. */}
          <p className={s.eyebrow} data-sky-avoid="text">AETHER ERP / GESTIÓN EMPRESARIAL</p>
          <h1 id="hero-title" className={s.title} data-sky-avoid="text">
            <span>Opera.</span> <span>Controla.</span> <span className={s.gold}>Decide.</span>
          </h1>
          <p className={s.lead} data-sky-avoid="text">Ventas, inventario, finanzas, contabilidad y personas en un solo sistema de gestión. Hecho para empresas chilenas.</p>
          <div className={s.actions}>
            <a className={s.primary} href="#modulos" data-magnetic data-sky-avoid>Quiero conocer Aether <ArrowUpRight size={18} aria-hidden="true" /></a>
            <a className={s.secondary} href="#como-funciona" data-sky-avoid>Ver cómo funciona <ArrowDown size={17} aria-hidden="true" /></a>
          </div>
          <Link className={s.corporate} href="/empresas" data-sky-avoid>
            <Building2 size={16} aria-hidden="true" />
            <span>¿Evalúas Aether para tu empresa? <strong>Ver la versión corporativa</strong></span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
        {/* La numeración es decorativa: no es una secuencia de pasos. */}
        <ul className={s.facts} data-sky-avoid>
          {facts.map(([number, title, text]) => (
            <li key={number}><span className={s.factNumber} aria-hidden="true">{number}</span><p><strong>{title}</strong> {text}</p></li>
          ))}
        </ul>
      </div>
    </section>
  );
}
