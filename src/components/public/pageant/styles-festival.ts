import { FESTIVAL_STAR, FESTIVAL_STAR_BAND } from '@/lib/events/festival-art';
import { FESTIVAL_COLORS as C, PAGEANT_LOOK_ATTRIBUTE } from '@/lib/events/pageant-look';
import { withFontAdjust } from './styles';

/**
 * Hoja del estilo «Festival» del micrositio (`options.look`). Va DESPUÉS de la
 * hoja base y ANTES de la tipografía y la paleta, así la organización puede
 * cambiar letra y colores sin perder la composición. Cada `&` es el contenedor
 * con el estilo puesto: nada de esta hoja toca un sitio con el estilo «Gala».
 *
 * Todo el sitio es de noche: las secciones «papel» de la hoja base se conservan
 * en el orden y en el editor, pero aquí se tiñen de azul profundo. Por eso sus
 * variables (`--paper`, `--ink`…) se cambian en la sección y no en la raíz: en
 * la raíz `--ink` sigue siendo la tinta que va sobre los botones de color.
 */
const SCOPE = `.pgs[${PAGEANT_LOOK_ATTRIBUTE}='festival']`;

/** Estrella de ocho puntas de fondo (blanca y translúcida: sirve con cualquier paleta). */
const ghostStar = (opacity: number) => {
  const paths = FESTIVAL_STAR.edges.map((d) => `%3Cpath d='${d}'/%3E`).join('');
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='-104 -104 208 208' fill='none' stroke='%23fff' stroke-opacity='${opacity}' stroke-width='.7'%3E${paths}%3C/svg%3E")`;
};

/** Las dos franjas de la estrella como máscara: por ellas corre la luz de la portada. */
const STAR_BANDS = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='-104 -104 208 208' fill='none' stroke='%23fff' stroke-width='${FESTIVAL_STAR_BAND}' stroke-miterlimit='6'%3E%3Cpath d='${FESTIVAL_STAR.outer}'/%3E%3Cpath d='${FESTIVAL_STAR.inner}'/%3E%3C/svg%3E")`;

const SELECT_ARROW = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%23c9c6dd' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 6l4 4 4-4'/%3E%3C/svg%3E")`;

/** Tarjeta oscura con un hilo de luz arriba (pasos, avisos, paquetes, corte de honor…). */
const CARD = `border: 1px solid var(--line-night); border-radius: var(--round); background: linear-gradient(165deg, rgba(var(--panel-2-rgb), 0.72), rgba(var(--panel-rgb), 0.72)); box-shadow: none;`;

export const PAGEANT_FESTIVAL_STYLES = withFontAdjust(
  `
& {
  --night: ${C.night}; --night-2: ${C.night2}; --night-3: ${C.night3};
  --night-rgb: 5, 6, 15; --panel-rgb: 10, 12, 30; --panel-2-rgb: 31, 20, 72; --panel-3-rgb: 24, 18, 60;
  --glow-rgb: 122, 60, 240; --glow-2-rgb: 36, 103, 255; --glow-3-rgb: 226, 62, 160;
  --on-night: ${C.text}; --on-night-dim: rgba(226, 223, 244, 0.74);
  --line-night: rgba(214, 206, 255, 0.17); --copihue: #ff9db0;
  --a: ${C.accent}; --a-bright: ${C.accentBright}; --a-mid: ${C.accentMid}; --a-deep: ${C.accent};
  --ink: ${C.onAccent};
  /* Propias del estilo: la chispa (etiquetas y botones), la cinta de luz y el neón de la estrella. */
  --spark: ${C.spark}; --on-accent: ${C.onAccent}; --round: 6px;
  --r-1: ${C.cobalt}; --r-2: ${C.cyan}; --r-3: ${C.violet}; --r-4: ${C.magenta}; --r-5: ${C.spark};
  --neon-1: #ffffff; --neon-2: #dcd6ff; --neon-3: #f6cdec;
  --aura-1: var(--r-1); --aura-2: var(--r-3); --aura-3: var(--r-4);
  --display: var(--wsf-poppins), 'Poppins', system-ui, sans-serif;
  --serif: var(--wsf-poppins), 'Poppins', system-ui, sans-serif;
  --numeric: var(--wsf-poppins), 'Poppins', system-ui, sans-serif;
  --sans: var(--wsf-poppins), 'Poppins', system-ui, sans-serif;
  --gutter: clamp(1.15rem, 5vw, 4.5rem);
}
/* Con colores propios, la chispa y las luces salen de la paleta (ya derivada para leerse de noche). */
&[data-palette] {
  --spark: var(--a); --on-accent: var(--night);
  --r-1: rgb(var(--glow-3-rgb)); --r-2: rgb(var(--glow-2-rgb)); --r-3: rgb(var(--glow-rgb)); --r-4: var(--a-mid); --r-5: var(--a);
  --neon-1: #fff; --neon-2: var(--a-bright); --neon-3: var(--a);
}
& .pgs-section.is-deep, & .pgs-footer {
  --night: ${C.night}; --night-2: ${C.night2}; --night-3: ${C.night3};
  --night-rgb: 5, 6, 15; --panel-rgb: 10, 12, 30; --panel-2-rgb: 31, 20, 72; --panel-3-rgb: 24, 18, 60;
  --glow-rgb: 122, 60, 240; --glow-2-rgb: 36, 103, 255; --glow-3-rgb: 226, 62, 160;
  --line-night: rgba(214, 206, 255, 0.17);
}
/* El «papel» de este estilo: azul profundo con texto claro. */
& .pgs-section.is-paper, & .pgs-lead, & .pgs-includes li {
  --paper: var(--night-2); --paper-2: var(--night-3); --ink: var(--on-night); --ink-soft: var(--on-night-dim);
  --line-paper: var(--line-night); --a-deep: var(--a); --copihue: #ff9db0;
}
& ::selection { background: var(--spark); color: var(--on-accent); }
& .is-paper :focus-visible { outline-color: var(--a); }
& .pgs-skip { background: var(--spark); color: var(--on-accent); border-radius: var(--round); }
& .pgs-wrap { max-width: 84rem; }
/* Las secciones del estudio parten del mismo borde que las propias. El tema escribe --ws-max en línea: por eso el !important. */
& .ws-root { --ws-max: 84rem !important; }
& .ws-section > .ws-reveal.px-5 { padding-left: var(--gutter); padding-right: var(--gutter); }
& em:not(.ws-root em) { font-style: normal; font-weight: inherit; }
& .pgs-eyebrow { font-size: 0.78rem; letter-spacing: 0.2em; color: var(--spark); }
& .pgs-section-head > .pgs-eyebrow, & .pgs-lead-intro > .pgs-eyebrow { margin-bottom: 1rem; }

/* ── Botones: rectos y sólidos, en caja baja ── */
& .pgs-btn { min-height: 3.35rem; padding: 0.95rem 1.7rem; border-radius: var(--round); font: 600 0.95rem/1.2 var(--sans); letter-spacing: 0; text-transform: none; }
& .pgs-btn.is-gold, & a.pgs-btn.is-gold { background: var(--spark); color: var(--on-accent); box-shadow: none; }
& .pgs-btn.is-gold::after { background: linear-gradient(110deg, transparent 30%, rgba(255, 255, 255, 0.4) 50%, transparent 70%); }
& .pgs-btn.is-gold:hover { box-shadow: 0 18px 44px -20px var(--spark); }
& .pgs-btn.is-ghost { background: rgba(var(--night-rgb), 0.45); border-color: rgba(226, 223, 244, 0.34); backdrop-filter: none; -webkit-backdrop-filter: none; }
& .pgs-btn.is-ghost:hover { border-color: var(--on-night); color: var(--on-night); background: rgba(226, 223, 244, 0.08); }
& .pgs-btn.is-ink, & a.pgs-btn.is-ink { background: var(--on-night); color: var(--night); }
& .pgs-form .pgs-btn.is-ink { background: var(--spark); color: var(--on-accent); }
& .pgs-btn.is-ink:hover { background: var(--a-bright); box-shadow: none; }
& .pgs-btn.is-small { min-height: 2.6rem; padding: 0.55rem 1.1rem; font-size: 0.82rem; }
& .pgs-btn-note { letter-spacing: 0; }
& .pgs-link { font-size: 0.95rem; letter-spacing: 0; text-transform: none; color: var(--on-night); border-bottom-color: var(--spark); padding-bottom: 0.3rem; }
& .pgs-link:hover { border-bottom-color: var(--on-night); }

/* ── Barra superior y menú ── */
/* La barra ocupa todo el ancho, pero su contenido parte donde parte el de las secciones. */
& .pgs-top { padding: 1.15rem max(var(--gutter), calc((100vw - 84rem) / 2 + var(--gutter))); }
& .pgs-top.is-solid { padding-top: 0.75rem; padding-bottom: 0.75rem; background: rgba(var(--night-rgb), 0.88); }
& .pgs-brand-mark { width: 2rem; height: 2rem; }
& .pgs-brand-mark.is-logo { width: 2.6rem; height: 2.6rem; }
& .pgs-brand-name { font-size: 1.02rem; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; }
& .pgs-brand-lead { font-weight: 400; color: var(--on-night-dim); }
& .pgs-nav a { font-size: 0.86rem; letter-spacing: 0; text-transform: none; }
& .pgs-nav a::after { height: 2px; background: var(--spark); bottom: -0.25rem; }
& .pgs-audience { border-radius: calc(var(--round) + 2px); border-color: var(--line-night); box-shadow: none; backdrop-filter: none; }
& .pgs-audience button { border-radius: var(--round); font-size: 0.78rem; letter-spacing: 0; text-transform: none; }
& .pgs-audience button.is-active { background: var(--on-night); color: var(--night); box-shadow: none; }
& .pgs-burger { border-radius: var(--round); }
& .pgs-menu { background: ${ghostStar(0.16)} right -12rem bottom -10rem / 34rem no-repeat, radial-gradient(110% 80% at 90% 100%, var(--night-3), var(--night) 72%); }
& .pgs-menu ol a { font-weight: 600; letter-spacing: -0.03em; font-size: clamp(1.7rem, 7.4vw, 2.8rem); }
& .pgs-menu-index { color: var(--spark); letter-spacing: 0.06em; }

/* ── Portada ── */
& .pgs-hero { align-items: stretch; justify-content: stretch; background: var(--night); }
& .pgs-hero-inner { max-width: 84rem; margin: 0 auto; padding: 6.5rem var(--gutter) 3.5rem; display: grid; grid-template-columns: minmax(0, 1fr); align-content: center; align-items: center; gap: 0.5rem; text-align: left; }
& .pgs-hero-copy { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: flex-start; min-width: 0; }
& .pgs-hero-eyebrow { margin: 0 0 1.5rem; color: var(--spark); font-size: 0.8rem; letter-spacing: 0.24em; }
& .pgs-title { --size: calc(88vw / (var(--pgs-fit, 4) * 1.07)); align-items: flex-start; width: 100%; }
& .pgs-title::before { display: none; }
& .pgs-title-lead { font-size: clamp(1.05rem, min(calc(84vw / var(--pgs-lead-fit, 12)), 3.2vw), 2.1rem); font-weight: 500; letter-spacing: 0.26em; margin: 0; text-align: left; text-transform: uppercase; text-shadow: none; }
& .pgs-title-rule { display: none; }
& .pgs-title-main { width: 100%; font-weight: 700; font-size: min(13rem, var(--size), var(--tall, 22vh)); line-height: 0.98; letter-spacing: -0.045em; margin: 0.1rem 0 0; padding: 0; text-transform: uppercase; background: linear-gradient(178deg, #fff 32%, #dcdcf0 56%, #9ba0cc 88%); -webkit-background-clip: text; background-clip: text; }
& .pgs-title-edition { font-family: var(--display); font-size: clamp(2.2rem, min(var(--size), var(--tall, 22vh)), 13rem); font-weight: 700; line-height: 0.92; letter-spacing: -0.045em; margin: 0; max-width: 100%; white-space: nowrap; color: var(--a); }
& .pgs-title-edition::before, & .pgs-title-edition::after { display: none; }
& .pgs-hero-call { margin: 1.7rem 0 0; font-size: clamp(1.35rem, 2.5vw, 2.05rem); font-weight: 600; line-height: 1.2; letter-spacing: -0.025em; }
& .pgs-tagline { text-wrap: balance; margin: 0.7rem 0 0; max-width: 32rem; font-size: clamp(1rem, 1.4vw, 1.15rem); font-style: normal; line-height: 1.65; color: var(--on-night-dim); }
& .pgs-pills { justify-content: flex-start; margin-top: 1.5rem; }
& .pgs-pills li { border-radius: var(--round); border-color: var(--line-night); background: rgba(var(--night-rgb), 0.55); font-size: 0.82rem; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--on-night); }
& .pgs-pill-mark { color: var(--spark); }
& .pgs-hero-host-name { letter-spacing: -0.01em; }
& .pgs-hero-host-mark { color: var(--neon-2); }
& .pgs-hero-meta { justify-content: flex-start; font-size: 1rem; letter-spacing: 0; color: var(--on-night); }
& .pgs-hero-meta .pgs-inline-icon { color: var(--spark); }
& .pgs-countdown { justify-content: flex-start; gap: clamp(1.2rem, 3vw, 2.4rem); margin-top: 1.9rem; min-height: 4.4rem; }
& .pgs-count { min-width: 0; flex: none; max-width: none; padding: 0; align-items: flex-start; }
& .pgs-count + .pgs-count::before { display: none; }
& .pgs-count-value { font-size: clamp(2.1rem, 4vw, 3.1rem); font-weight: 600; letter-spacing: -0.04em; }
& .pgs-count-label { margin-top: 0.4rem; font-size: 0.75rem; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--on-night-dim); }
& .pgs-hero-ctas { justify-content: flex-start; margin-top: 2rem; }
& .pgs-hero-note { font-size: 0.9rem; letter-spacing: 0; }
& .pgs-scroll-cue { display: none; }
& .pgs-hero-cover { z-index: -1; }
& .pgs-hero-cover img { filter: none; object-position: center; }
& .pgs-hero.has-cover .pgs-hero-cover::after { background: linear-gradient(90deg, rgba(var(--night-rgb), 0.94) 0%, rgba(var(--night-rgb), 0.78) 38%, rgba(var(--night-rgb), 0.22) 78%), linear-gradient(0deg, var(--night) 0%, transparent 34%); }

/* Fondo de la portada: halos, cinta de luz y un velo que protege el texto. */
& .pgs-fest-sky { position: absolute; inset: 0; z-index: -1; pointer-events: none; overflow: hidden; }
& .pgs-fest-halo { position: absolute; inset: 0; background:
  radial-gradient(46% 64% at 80% 46%, rgba(var(--glow-rgb), 0.5), transparent 74%),
  radial-gradient(50% 56% at 0% 108%, rgba(var(--glow-2-rgb), 0.55), transparent 74%),
  radial-gradient(36% 46% at 106% 0%, rgba(var(--glow-3-rgb), 0.42), transparent 76%); }
& .pgs-fest-ribbon { position: absolute; inset: -4%; width: 108%; height: 108%; max-width: none; will-change: transform; animation: pgs-fest-sway 26s ease-in-out infinite alternate; }
@keyframes pgs-fest-sway { from { transform: translate3d(-1.6%, 1.4%, 0); } to { transform: translate3d(1.6%, -1.4%, 0); } }
& .pgs-fest-veil { position: absolute; inset: 0; background: radial-gradient(72% 74% at 8% 40%, rgba(var(--night-rgb), 0.9) 30%, transparent 78%), linear-gradient(0deg, rgba(var(--night-rgb), 0.72) 0%, transparent 16%); }

/* La estrella con corona. Los ecos son capas completas que crecen y se apagan, como el sonido de un parlante. */
& .pgs-fest-star { position: relative; justify-self: center; width: min(100%, 62vw, 25.5vh, 19rem); aspect-ratio: 1; order: -1; transform-style: preserve-3d; transform: perspective(60rem) rotateX(calc(var(--lean-y, 0) * -9deg)) rotateY(calc(var(--lean-x, 0) * 11deg)); transition: transform 0.7s var(--ease); }
& .pgs-fest-star > * { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
& .pgs-fest-star > .pgs-fest-glow { inset: -32%; width: auto; height: auto; background: radial-gradient(closest-side, rgba(var(--glow-rgb), 0.5), rgba(var(--glow-3-rgb), 0.16) 52%, transparent 78%); }
& .pgs-fest-echo { stroke: var(--neon-2); stroke-width: 0.9; opacity: 0; will-change: transform, opacity; animation: pgs-fest-echo 7.5s linear infinite; }
& .pgs-fest-echo.is-2 { animation-delay: 2.5s; }
& .pgs-fest-echo.is-3 { animation-delay: 5s; }
@keyframes pgs-fest-echo { 0% { transform: scale(0.98); opacity: 0; } 14% { opacity: 0.6; } 100% { transform: scale(1.6); opacity: 0; } }
& .pgs-fest-line { stroke-dasharray: 100; stroke-dashoffset: 100; animation: pgs-draw 2.2s 0.15s var(--ease) forwards; }
& .pgs-fest-line.is-inner { animation-delay: 0.6s; }
/* El color alrededor respira; la luz blanca da la vuelta por las dos franjas. */
& .pgs-fest-bloom { opacity: 0; will-change: opacity; animation: pgs-fade 1.4s 1.3s ease forwards, pgs-fest-breathe 5s 2.7s ease-in-out infinite alternate; }
@keyframes pgs-fest-breathe { from { opacity: 1; } to { opacity: 0.55; } }
& .pgs-fest-star > .pgs-fest-shine { overflow: hidden; -webkit-mask: ${STAR_BANDS} center / 100% 100% no-repeat; mask: ${STAR_BANDS} center / 100% 100% no-repeat; }
& .pgs-fest-shine::before { content: ''; position: absolute; inset: -22%; opacity: 0; background: conic-gradient(transparent 0 68%, color-mix(in srgb, var(--aura-2) 70%, transparent) 82%, color-mix(in srgb, var(--aura-3) 85%, transparent) 91%, #fff 98%, transparent); will-change: transform; animation: pgs-fade 1s 2.2s ease forwards, pgs-fest-orbit 6s linear infinite; }
@keyframes pgs-fest-orbit { to { transform: rotate(360deg); } }
& .pgs-fest-star > .pgs-fest-tiara { inset: 41.5% auto auto 34%; width: 32%; height: auto; transform: translateZ(3rem); }

/* El símbolo propio ocupa el lugar de la estrella. El destello es una franja de luz que lo cruza, recortada con su silueta. */
& .pgs-fest-star > .pgs-fest-logo { object-fit: contain; animation: pgs-fest-arrive 1.1s 0.15s var(--ease) backwards; }
@keyframes pgs-fest-arrive { from { opacity: 0; transform: scale(0.82); } }
& .pgs-fest-star > .pgs-fest-glint { overflow: hidden; }
& .pgs-fest-glint::before { content: ''; position: absolute; inset: -10% 0; background: linear-gradient(105deg, transparent 38%, rgba(255, 255, 255, 0.55) 50%, transparent 62%); transform: translateX(-110%); will-change: transform; animation: pgs-fest-glint 6.5s 2.2s ease-in-out infinite; }
@keyframes pgs-fest-glint { 0% { transform: translateX(-110%); } 34%, 100% { transform: translateX(110%); } }

@media (min-width: 900px) {
  & .pgs-hero-inner { grid-template-columns: minmax(0, 1.28fr) minmax(0, 1fr); gap: clamp(1.5rem, 4vw, 4rem); padding-top: 7rem; padding-bottom: 5rem; }
  /* El ancho REAL de la columna del texto (1.28 de 2.28, sin márgenes): el nombre cabe aunque no alcance a medirse. */
  & .pgs-title { --size: calc(min(48vw, 39.5rem) / (var(--pgs-fit, 4) * 1.07)); }
  & .pgs-fest-star { width: min(100%, 32rem, 64vh); order: 0; }
  & .pgs-hero.has-cover .pgs-hero-inner { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); }
  & .pgs-hero.has-cover .pgs-title { --size: calc(min(50vw, 42rem) / (var(--pgs-fit, 4) * 1.07)); }
}
@media (max-width: 899px) {
  & .pgs-fest-tiara g { stroke-width: 2.1; }
  & .pgs-hero-inner { padding-top: 5.8rem; padding-bottom: 3.5rem; gap: 1.6rem; }
  & .pgs-hero.has-cover .pgs-hero-inner { align-content: end; padding-top: 46vh; }
  & .pgs-hero.has-cover .pgs-hero-cover::after { background: linear-gradient(0deg, var(--night) 22%, rgba(var(--night-rgb), 0.82) 52%, rgba(var(--night-rgb), 0.2) 88%); }
  & .pgs-fest-halo { background: radial-gradient(90% 38% at 60% 22%, rgba(var(--glow-rgb), 0.45), transparent 74%), radial-gradient(110% 34% at 0% 104%, rgba(var(--glow-2-rgb), 0.5), transparent 76%), radial-gradient(60% 26% at 106% 0%, rgba(var(--glow-3-rgb), 0.4), transparent 78%); }
  & .pgs-fest-ribbon { opacity: 0.62; }
  & .pgs-fest-veil { background: radial-gradient(140% 46% at 12% 72%, rgba(var(--night-rgb), 0.9) 36%, transparent 86%); }
}
@media (max-width: 640px) {
  & .pgs-hero-eyebrow { margin-bottom: 0.9rem; font-size: 0.72rem; letter-spacing: 0.18em; }
  & .pgs-title-lead { letter-spacing: 0.2em; }
  & .pgs-hero-call { margin-top: 1.1rem; }
  & .pgs-tagline { margin-top: 0.4rem; line-height: 1.5; }
  /* Deja sobre el botón de WhatsApp el de inscripción, aunque la bajada ocupe dos líneas. */
  & .pgs-fest-star { width: min(48vw, 21vh); }
  & .pgs-hero-host { margin-top: 1rem; gap: 0.7rem; }
  & .pgs-hero-host-mark { width: 2.3rem; height: 2.3rem; }
  & .pgs-hero-host-name { font-size: 0.97rem; }
  /* Con la línea del evento, las etiquetas empujarían el botón de inscripción bajo el de WhatsApp. */
  & .pgs-hero-host ~ .pgs-pills { display: none; }
  & .pgs-hero-ctas { margin-top: 1.2rem; }
  & .pgs-hero-meta { align-items: flex-start; font-size: 0.95rem; }
  & .pgs-countdown { justify-content: space-between; width: 100%; max-width: 22rem; }
  & .pgs-hero-ctas { max-width: none; }
  & .pgs-hero-ctas .pgs-btn.is-ghost { padding-left: 0.6rem; padding-right: 0.6rem; gap: 0.5rem; font-size: 0.82rem; letter-spacing: 0; }
}
/* Pantallas bajas: la portada se compacta para que el botón principal se vea sin bajar. Una etiqueta sola («Inscripción en línea») repite el botón; con cupos o plazo se muestran. */
@media (min-width: 900px) and (max-height: 840px) {
  & .pgs-title { --tall: 19vh; }
  & .pgs-hero-inner { padding-top: 5.6rem; padding-bottom: 2.4rem; }
  & .pgs-hero-eyebrow { margin-bottom: 0.8rem; }
  & .pgs-hero-call { margin-top: 1.1rem; }
  & .pgs-tagline { margin-top: 0.4rem; }
  & .pgs-hero-host { margin-top: 1rem; }
  & .pgs-hero-host ~ .pgs-pills:not(:has(li + li)) { display: none; }
  & .pgs-hero-ctas { margin-top: 1.3rem; }
}
@media (min-width: 641px) and (max-width: 899px) {
  & .pgs-title { --tall: 14vh; }
  & .pgs-hero-host ~ .pgs-pills:not(:has(li + li)) { display: none; }
}
@media (max-width: 640px) and (max-height: 760px) {
  & .pgs-hero-inner { padding-top: 5rem; gap: 1rem; }
  & .pgs-fest-star { width: min(48vw, 17vh); }
  & .pgs-hero-eyebrow { margin-bottom: 0.5rem; }
}
/* Aquí ambos botones coinciden en altura: el de inscripción le deja su espacio al de WhatsApp. */
@media (min-width: 350px) and (max-width: 640px) and (max-height: 760px) {
  &:has(.pgs-wa-float) .pgs-hero-ctas { padding-right: 4rem; }
}
/* Teléfono acostado: el texto y la estrella van lado a lado, como en el computador. */
@media (min-width: 560px) and (max-width: 899px) and (max-height: 500px) {
  & .pgs-hero:not(.has-cover) .pgs-hero-inner { grid-template-columns: minmax(0, 1.28fr) minmax(0, 1fr); align-items: start; padding-top: 5rem; }
  & .pgs-title { --size: calc(48vw / (var(--pgs-fit, 4) * 1.07)); --tall: 21vh; }
  & .pgs-fest-star { width: min(100%, 68vh); order: 0; }
  & .pgs-hero-eyebrow { margin-bottom: 0.5rem; }
  & .pgs-hero-call { margin-top: 0.8rem; }
}

/* ── Cinta: letra gruesa con estrellas ── */
& .pgs-ribbon { padding: 1.25rem 0; background: var(--night); }
& .pgs-ribbon-item { gap: 2rem; padding-right: 2rem; font-size: 1.05rem; font-weight: 600; letter-spacing: -0.01em; text-transform: none; }
& .pgs-ribbon-diamond { width: 1.15rem; height: 1.15rem; color: var(--spark); }

/* ── Secciones ── */
& .pgs-section { padding: clamp(4.5rem, 10vw, 8.5rem) 0; }
& .pgs-section.is-compact { padding-top: clamp(3rem, 7vw, 5rem); padding-bottom: clamp(3rem, 7vw, 5rem); }
& .pgs-section.is-airy { padding-top: clamp(6.5rem, 15vw, 12rem); padding-bottom: clamp(6.5rem, 15vw, 12rem); }
& .pgs-section.is-paper { isolation: isolate; background: var(--night-2); }
& .pgs-section.is-paper.is-soft { background: linear-gradient(180deg, var(--night-2), var(--night)); }
& .pgs-section.is-night { background: var(--night); }
& .pgs-section.is-night::before { background: linear-gradient(90deg, var(--line-night), var(--line-night)) top center / 100% 1px no-repeat, radial-gradient(46% 60% at 100% 0%, rgba(var(--glow-rgb), 0.2), transparent 72%); }
/* Aquí los textos y botones van a la izquierda: el botón de WhatsApp pasa a la derecha para no taparlos. */
& .pgs-wa-float { left: auto; right: 18px; }
& .pgs-section.is-deep { background: var(--night); overflow: clip; }
& .pgs-section.is-deep::before { transform: none; background:
  linear-gradient(90deg, var(--line-night), var(--line-night)) top center / 100% 1px no-repeat,
  radial-gradient(58% 72% at 50% 112%, rgba(var(--glow-rgb), 0.5), transparent 72%),
  radial-gradient(34% 50% at 0% 100%, rgba(var(--glow-2-rgb), 0.28), transparent 74%),
  radial-gradient(34% 50% at 100% 100%, rgba(var(--glow-3-rgb), 0.24), transparent 74%); }
& .pgs-section.is-deep::after { content: ''; position: absolute; z-index: -1; right: -9rem; top: -5rem; width: 34rem; height: 34rem; max-width: 90%; pointer-events: none; background: ${ghostStar(0.13)} center / contain no-repeat; }
/* Dos secciones profundas seguidas: la segunda enciende otra luz, para que no se vean repetidas. */
& .pgs-section.is-deep + .pgs-section.is-deep::after { display: none; }
& .pgs-section.is-deep + .pgs-section.is-deep::before { background:
  linear-gradient(90deg, var(--line-night), var(--line-night)) top center / 100% 1px no-repeat,
  radial-gradient(52% 78% at 0% 50%, rgba(var(--glow-rgb), 0.34), transparent 74%),
  radial-gradient(40% 60% at 104% 100%, rgba(var(--glow-2-rgb), 0.26), transparent 74%); }
& .pgs-section-head { max-width: 52rem; }
& .pgs-section-head.is-split { max-width: none; }
/* Todo parte del mismo borde izquierdo; solo un aviso con botones propios (convocatoria sin abrir) va al centro, como cierre. */
& .pgs-section-head.is-center:not(:has(.pgs-hero-ctas)) { margin-left: 0; margin-right: 0; align-items: flex-start; text-align: left; }
& .pgs-hero-ctas { max-width: none; }
& .pgs-section-head .pgs-hero-ctas { justify-content: center; }
& .pgs-kicker, & .pgs-kicker.is-paper { gap: 0.65rem; margin-bottom: 1.3rem; font-size: 0.78rem; letter-spacing: 0.2em; color: var(--spark); }
& .pgs-kicker-index { font-size: inherit; font-weight: 600; letter-spacing: 0.06em; }
& .pgs-kicker-rule { width: 1px; height: 1.1em; transform: rotate(18deg); opacity: 0.75; }
& .pgs-h2 { font-weight: 600; font-size: clamp(1.85rem, 1.2rem + 3.3vw, 4.4rem); line-height: 1.06; letter-spacing: -0.04em; }
& .pgs-h2.is-long { font-size: clamp(1.7rem, 1.15rem + 2.3vw, 3.2rem); }
& .pgs-h2.is-xlong { font-size: clamp(1.45rem, 1.1rem + 1.5vw, 2.4rem); }
/* La palabra destacada cambia de color, no de letra: sigue a la del título salvo que se elija otra para ella. */
& .pgs-h2 em, & .pgs-h3 em, & .pgs-lead .pgs-h3 em { background: none; color: var(--a); font-family: inherit; font-size: 1em; font-size-adjust: inherit; }
& .pgs-lead-intro .pgs-h2.is-long { font-size: clamp(1.7rem, 2.75vw, 2.8rem); }
& .pgs-h2 em { display: block; }
& .pgs-h3 { font-weight: 600; font-size: clamp(1.4rem, 2.6vw, 2.1rem); letter-spacing: -0.03em; }
& .pgs-note { font-size: 1.05rem; }

/* ── El certamen ── */
& .pgs-prose p { font-size: 1.05rem; line-height: 1.8; }
& .pgs-prose p.is-lead { font-size: clamp(1.15rem, 0.95rem + 0.65vw, 1.45rem); line-height: 1.6; letter-spacing: -0.012em; }
& .pgs-prose p.is-lead::first-letter { float: none; font-family: inherit; font-size-adjust: inherit; font-size: inherit; line-height: inherit; margin: 0; color: inherit; }
& .pgs-stat { justify-content: flex-end; }
& .pgs-stat dd { font-weight: 600; letter-spacing: -0.05em; }
& .pgs-stat dt { font-size: 0.85rem; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--spark); }

/* ── El camino ── */
& .pgs-journey-node { border-radius: var(--round); font-size: 1rem; font-weight: 600; }
& .pgs-journey li.is-done .pgs-journey-node { background: var(--a); color: var(--on-accent); }
& .pgs-journey li.is-done::before { background: var(--a); }
& .pgs-journey li.is-current .pgs-journey-node { border-color: var(--spark); color: var(--spark); box-shadow: 0 0 0 6px color-mix(in srgb, var(--spark) 14%, transparent); }
& .pgs-journey-title { font-size: 1.25rem; font-weight: 600; letter-spacing: -0.02em; }
& .pgs-journey-now { border-radius: 4px; font-weight: 600; letter-spacing: 0; text-transform: none; font-size: 0.75rem; background: color-mix(in srgb, var(--spark) 14%, transparent); color: var(--spark); border-color: transparent; }

/* ── Inscripción, pasos y avisos ── */
& .pgs-steps li, & .pgs-callout, & .pgs-package, & .pgs-court li, & .pgs-apply-countdown, & .pgs-includes li { ${CARD} }
& .pgs-steps li:hover, & .pgs-package:hover, & .pgs-includes li:hover { box-shadow: none; border-color: color-mix(in srgb, var(--a) 55%, transparent); }
& .pgs-steps-num, & .pgs-sent-mark { border-radius: var(--round); background: var(--a); color: var(--on-accent); box-shadow: none; }
& .pgs-steps-title { font-weight: 600; }
& .pgs-steps::before { display: none; }
& .pgs-steps, & .pgs-includes, & .pgs-callout { max-width: none; }
& .pgs-callout-note { max-width: 52rem; margin-left: 0; }
& .pgs-reqs ul { list-style: disc; }
& .pgs-includes + .pgs-note { margin-left: 0; margin-right: 0; text-align: left; }
& .pgs-steps li { padding: 1.4rem 1.5rem; }
@media (min-width: 900px) {
  & .pgs-steps { grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr)); gap: 1.1rem; }
  & .pgs-steps li { grid-template-columns: minmax(0, 1fr); align-content: start; padding: 1.8rem 1.7rem 2.1rem; }
  & .pgs-steps-num { grid-row: auto; margin-bottom: 2.4rem; }
  & .pgs-steps-title { font-size: 1.2rem; letter-spacing: -0.02em; }
  & .pgs-includes { grid-template-columns: repeat(auto-fit, minmax(17rem, 1fr)); }
  & .pgs-callout.is-center { flex-direction: row; justify-content: space-between; text-align: left; gap: 2.5rem; padding: 2rem 2.2rem; }
  & .pgs-callout.is-center .pgs-btn { flex: none; }
}
& .pgs-includes li { color: var(--on-night); font-weight: 500; }
& .pgs-includes li::before { width: 3px; background: var(--spark); }
& .pgs-check { border-radius: 4px; }
& .pgs-includes .pgs-check { background: color-mix(in srgb, var(--a) 18%, transparent); }
& .pgs-callout-mark { border-radius: var(--round); }
& .pgs-callout .pgs-callout-title { font-size: 1.3rem; font-weight: 600; letter-spacing: -0.02em; }
& .pgs-callout strong { color: var(--on-night); }

/* ── Formularios de noche ── */
& .pgs-lead { border-radius: calc(var(--round) * 2); background: linear-gradient(165deg, rgb(var(--panel-3-rgb)), rgb(var(--panel-rgb)) 60%); color: var(--on-night); box-shadow: 0 0 0 1px var(--line-night); }
& .pgs-lead::before { left: 0; right: auto; width: 6rem; border-radius: 0; background: var(--spark); }
& .pgs-form, & .pgs-lead { color-scheme: dark; }
& .pgs-field label { font-size: 0.85rem; font-weight: 500; letter-spacing: 0; text-transform: none; }
& .pgs-field label span { letter-spacing: 0; }
& .pgs-field input, & .pgs-field select, & .pgs-field textarea { border-radius: var(--round); border-color: rgba(226, 223, 244, 0.26); background-color: rgba(var(--night-rgb), 0.55); color: var(--on-night); }
& .pgs-field select { background-image: ${SELECT_ARROW}; }
& .pgs-field select option { background: var(--night-2); color: var(--on-night); }
& .pgs-field input::placeholder, & .pgs-field textarea::placeholder { color: rgba(226, 223, 244, 0.6); }
& .pgs-field input:focus, & .pgs-field select:focus, & .pgs-field textarea:focus { border-color: var(--a); box-shadow: 0 0 0 3px color-mix(in srgb, var(--a) 28%, transparent); }
& .pgs-field.has-error input, & .pgs-field.has-error select, & .pgs-field.has-error textarea { border-color: var(--copihue); }
& .pgs-reqs, & .pgs-lead-pick { border-radius: var(--round); background: color-mix(in srgb, var(--a) 12%, var(--night-2)); }
& .pgs-reqs strong { font-size: 0.85rem; letter-spacing: 0; text-transform: none; }
& .pgs-sent h3 { font-weight: 600; font-size: 1.6rem; letter-spacing: -0.03em; }

/* ── Candidatas, ficha y votación ── */
& .pgs-card-photo, & .pgs-hof-card-photo, & .pgs-hof-photo, & .pgs-hof-photo > img, & .pgs-winner-photo > img, & .pgs-winner-photo > .pgs-monogram { border-radius: var(--round); }
& .pgs-card-photo::after, & .pgs-hof-card-photo::after, & .pgs-hof-photo::after { inset: auto 0 0; height: 3px; border: 0; border-radius: 0; background: var(--spark); }
& .pgs-hof-card-photo::after, & .pgs-hof-photo::after { opacity: 1; }
& .pgs-card-number, & .pgs-dialog-number, & .pgs-hof-card-year { color: var(--on-night); -webkit-text-stroke: 0; font-weight: 600; letter-spacing: -0.04em; }
& .pgs-card-name, & .pgs-hof-card-name { font-weight: 600; letter-spacing: -0.02em; font-size: clamp(1rem, 4vw, 1.3rem); }
& .pgs-card-rep, & .pgs-dialog-rep, & .pgs-winner-rep, & .pgs-hof-card-title { font-size: 0.8rem; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--spark); }
& .pgs-card-more { letter-spacing: 0; text-transform: none; font-size: 0.8rem; }
& .pgs-card-flag, & .pgs-badge { border-radius: 4px; font-size: 0.72rem; font-weight: 600; letter-spacing: 0; text-transform: none; background: var(--a); color: var(--on-accent); }
& .pgs-card-flag.is-soft { background: rgba(var(--night-rgb), 0.82); color: var(--a); }
& .pgs-badge.is-soft { background: none; color: var(--a); }
& .pgs-card.is-winner .pgs-card-photo { box-shadow: 0 0 0 2px var(--spark); }
& .pgs-monogram { background: ${ghostStar(0.42)} center / 88% no-repeat, radial-gradient(90% 80% at 50% 108%, rgba(var(--glow-rgb), 0.62), transparent 74%), radial-gradient(70% 60% at 100% 0%, rgba(var(--glow-2-rgb), 0.34), transparent 74%), var(--night-2); }
& .pgs-monogram::before { display: none; }
& .pgs-monogram span { color: var(--on-night); -webkit-text-stroke: 0; font-weight: 700; letter-spacing: -0.05em; margin-bottom: 0; }
& .pgs-dialog { border-radius: calc(var(--round) * 2); }
& .pgs-dialog-close, & .pgs-dialog-nav button { border-radius: var(--round); }
& .pgs-dialog-name, & .pgs-winner-name, & .pgs-hof-name { font-weight: 600; letter-spacing: -0.04em; }
& .pgs-dialog-name { font-size: clamp(1.8rem, 4vw, 2.8rem); }
& .pgs-winner-name { font-size: clamp(2.2rem, 6.4vw, 5rem); }
& .pgs-hof-name { font-size: clamp(1.7rem, 4.4vw, 3.4rem); }
& .pgs-dialog-bio { font-size: 1.05rem; line-height: 1.7; }
& .pgs-dialog-nav { letter-spacing: 0; }
& .pgs-ranking-pos, & .pgs-ranking-votes { font-weight: 600; letter-spacing: -0.03em; }
& .pgs-ranking-name { font-size: 1.15rem; font-weight: 600; letter-spacing: -0.02em; }
& .pgs-ranking li.is-first .pgs-ranking-name { font-size: 1.5rem; }
& .pgs-ranking-num, & .pgs-ranking-votes small { font-size: 0.75rem; font-weight: 400; letter-spacing: 0; text-transform: none; }
& .pgs-bar span { background: linear-gradient(90deg, var(--r-1), var(--r-3), var(--r-5)); }
& .pgs-hof-year { font-weight: 700; color: var(--a); -webkit-text-stroke: 0; letter-spacing: -0.06em; font-size: clamp(4.5rem, 13vw, 9rem); }
& .pgs-hof-title { font-size: 0.95rem; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--spark); }
& .pgs-hof-span, & .pgs-hof-note { font-style: normal; font-size: 1.05rem; }
& .pgs-hof-nav button { border-radius: var(--round); }
& .pgs-hof-nav button:hover:not(:disabled) { color: var(--on-accent); }
& .pgs-hof-crown, & .pgs-winner-crown { filter: none; }
& .pgs-results { background: var(--night); }

/* ── La gala ── */
& .pgs-gala-num { flex: none; font-weight: 700; font-size: clamp(4.4rem, 12vw, 11rem); letter-spacing: -0.07em; white-space: nowrap; }
& .pgs-gala-month { min-width: 0; }
& .pgs-gala-month > span:first-child { font-style: normal; font-size: clamp(1.35rem, 3vw, 2.9rem); white-space: nowrap; font-weight: 600; letter-spacing: -0.04em; color: var(--a); }
& .pgs-gala-month > span:last-child { font-size: 0.95rem; font-weight: 500; letter-spacing: 0; text-transform: none; }
& .pgs-gala-tba { font-style: normal; font-weight: 600; letter-spacing: -0.03em; font-size: clamp(1.6rem, 4vw, 2.4rem); }
& .pgs-gala-info .pgs-h2 { font-size: clamp(1.7rem, 1.1rem + 2.6vw, 3.4rem); }

/* ── Auspicios y dirección ── */
& .pgs-sponsor-label { font-size: 0.85rem; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--spark); }
& .pgs-sponsor-label span, & .pgs-sponsor-label span:last-child { background: var(--line-night); }
& .pgs-sponsor-tier li { font-weight: 600; letter-spacing: -0.03em; }
& .pgs-package.is-featured { border-color: color-mix(in srgb, var(--spark) 70%, transparent); background: linear-gradient(165deg, rgb(var(--panel-2-rgb)), rgb(var(--panel-rgb)) 74%); box-shadow: none; }
& .pgs-package.is-featured::before { display: none; }
& .pgs-package.is-featured .pgs-package-head > .pgs-eyebrow { border-radius: 4px; background: var(--spark); color: var(--on-accent); letter-spacing: 0; }
& .pgs-package-head > .pgs-eyebrow, & .pgs-package-group, & .pgs-slots { font-size: 0.8rem; font-weight: 600; letter-spacing: 0; text-transform: none; }
& .pgs-package-name { font-size: 1.5rem; font-weight: 600; letter-spacing: -0.03em; }
& .pgs-package-price { background: none; color: var(--on-night); font-size: 1.9rem; font-weight: 600; letter-spacing: -0.04em; }
& .pgs-package-chevron { border-radius: 4px; }
& .pgs-package-actions .pgs-link { font-size: 0.9rem; }
& .pgs-director { max-width: none; }
& .pgs-director-photo { max-width: 28rem; border-radius: var(--round); border: 0; outline: 0; box-shadow: none; }
& .pgs-director-name { font-weight: 600; letter-spacing: -0.035em; color: var(--on-night); }
& .pgs-director-role { font-size: 0.95rem; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--spark); }
& .pgs-director-toggle { font-size: 0.95rem; font-weight: 600; letter-spacing: 0; text-transform: none; }

/* ── Preguntas ── */
& .pgs-faq-item summary { font-size: clamp(1.05rem, 1.7vw, 1.3rem); font-weight: 500; letter-spacing: -0.015em; }
& .pgs-faq-icon { color: var(--spark); }

/* ── Pie ── */
& .pgs-footer { background: radial-gradient(60% 60% at 50% 108%, rgba(var(--glow-rgb), 0.42), transparent 72%), var(--night); }
& .pgs-footer::before { background: var(--line-night); }
& .pgs-follow-label { color: var(--spark); font-size: 0.95rem; font-weight: 500; letter-spacing: 0; text-transform: none; }
& .pgs-follow-handle { font-style: normal; font-weight: 700; letter-spacing: -0.05em; font-size: clamp(1.8rem, 6vw, 4.8rem); }
& .pgs-follow-handle { display: block; width: 100%; line-height: 1.2; white-space: nowrap; }
& .pgs-footer-name { font-size: clamp(1.4rem, 3vw, 1.9rem); font-weight: 700; letter-spacing: -0.03em; background: none; color: var(--on-night); }
& .pgs-footer-edition { color: var(--a); }
& .pgs-footer-brand .pgs-brand-mark { filter: none; width: 2.6rem; height: 2.6rem; }
& .pgs-footer-brand .pgs-brand-mark.is-logo { width: 4.5rem; height: 4.5rem; }
& .pgs-footer-grid, & .pgs-partners { border-top-color: var(--line-night); }
& .pgs-partners-title { color: var(--spark); font-size: 0.95rem; font-weight: 500; letter-spacing: 0; text-transform: none; }
& .pgs-partner { border-radius: var(--round); background: #fbfaff; box-shadow: none; }
& ~ .aether-platform-badge { background: rgba(var(--night-rgb, 5, 6, 15), 0.8) !important; }
/* En pantallas chicas los botones ocupan todo el ancho y la etiqueta fija los tapaba: ahí va al pie de la página. */
@media (max-width: 899px) {
  & .pgs-footer { padding-bottom: 5.5rem; }
  & ~ .aether-platform-badge { position: relative; right: auto; bottom: auto; width: fit-content; margin: -3.6rem 0 1.6rem clamp(1.15rem, 5vw, 4.5rem); }
}

/* ── Franja del evento anfitrión ── */
& .pgs-host { background: linear-gradient(100deg, rgba(var(--glow-rgb), 0.46), rgba(var(--glow-2-rgb), 0.24) 62%, rgba(var(--glow-3-rgb), 0.22)), var(--night-2); }
& .pgs-host-unit { max-width: 9.5rem; color: var(--on-night); text-wrap: balance; }
& .pgs-host-kicker { color: var(--spark); }
& .pgs-host-name { font-weight: 600; letter-spacing: -0.035em; }
& .pgs-host-meta .pgs-inline-icon { color: var(--spark); }
& .pgs-host-number { font-weight: 700; letter-spacing: -0.06em; }

@media (max-width: 640px) {
  & .pgs-section.is-deep::after { width: 22rem; height: 22rem; top: -7rem; right: -8rem; }
  & .pgs-director-photo.pgs-monogram { aspect-ratio: 1; max-width: 20rem; margin-left: 0; }
}
@media (prefers-reduced-motion: reduce) {
  & .pgs-fest-line { stroke-dashoffset: 0; }
  & .pgs-fest-bloom { opacity: 1; }
  & .pgs-fest-echo { display: none; }
}
`.replaceAll('&', SCOPE)
);
