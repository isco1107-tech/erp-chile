import { FESTIVAL_STAR } from '@/lib/events/festival-art';
import { PAGEANT_MOTION_ATTRIBUTE, STAR_IRIS_OPEN, starIris } from '@/lib/events/pageant-motion';
import { withFontAdjust } from './styles';

/**
 * Hoja del movimiento «Espectáculo» (`options.motion`). Va después de la hoja
 * del estilo y sirve para los dos: solo usa variables que ambos definen (o un
 * respaldo). Reglas de la casa:
 *   - todo vive dentro de `prefers-reduced-motion: no-preference`;
 *   - en capas grandes solo se anima `transform`, `opacity` y sus equivalentes
 *     (`translate`, `rotate`, `scale`); el recorte de estrella es de una sola vez
 *     y sobre fotos;
 *   - lo que aparece al bajar parte oculto SOLO con `data-motion='on'` (lo pone
 *     `reveal.ts` cuando el detector está corriendo) y se muestra con `data-in`;
 *   - lo atado al scroll (`animation-timeline`) es un adorno: sin soporte, el
 *     sitio se ve completo y quieto en esa parte;
 *   - `data-still` lo congela todo en su estado final (capturas).
 */
const S = `.pgs[${PAGEANT_MOTION_ATTRIBUTE}]:not([data-still])`;
/** Con el detector de aparición corriendo. */
const M = `${S}[data-motion='on']`;

const SPARK = 'var(--spark, var(--a))';
/** Grupos cuyos hijos entran uno tras otro. */
const CAST = ':is(.pgs-steps, .pgs-includes, .pgs-stats, .pgs-journey, .pgs-ranking, .pgs-faq-list, .pgs-hof-rail)[data-reveal]';
/** Fotos que se abren en forma de estrella. */
const PHOTO = ':is(.pgs-director-photo, .pgs-hof-photo > img, .pgs-winner-photo > :first-child, .pgs-card-photo)';
/** Tarjetas que reciben la luz del puntero. */
const LIT = ':is(.pgs-steps > li, .pgs-includes > li, .pgs-package, .pgs-callout, .pgs-lead)';

const STAR_MASK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='-104 -104 208 208'%3E%3Cpath d='${FESTIVAL_STAR.shape}' fill='%23fff'/%3E%3C/svg%3E")`;

const cascade = (selector: string, step: number, start = 0) =>
  Array.from({ length: 7 }, (_, i) => `${selector} > :nth-child(${i === 6 ? 'n + 7' : i + 1}) { animation-delay: ${start + i * step}ms; }`).join('\n  ');

export const PAGEANT_MOTION_STYLES = withFontAdjust(`
.pgs-stardust { position: fixed; inset: 0; z-index: 30; width: 100%; height: 100%; pointer-events: none; }
.pgs[data-still] .pgs-stardust, .pgs-thread { display: none; }
.pgs-lights { position: absolute; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
.pgs-light { position: absolute; top: -6%; left: var(--at); width: 23rem; margin-left: -11.5rem; height: 104%; transform-origin: 50% 0; transform: rotate(var(--from)); opacity: 0; will-change: transform;
  background: conic-gradient(from 170deg at 50% 0%, transparent 0deg, rgba(var(--tone), 0.4) 9deg, rgba(var(--tone), 0.5) 10deg, rgba(var(--tone), 0.4) 11deg, transparent 20deg, transparent 360deg); }
.pgs-light.is-1 { --at: 58%; --tone: var(--glow-3-rgb); --from: 26deg; --to: 4deg; --pace: 9s; --on: 0.5s; }
.pgs-light.is-2 { --at: 74%; --tone: var(--glow-rgb); --from: -22deg; --to: 14deg; --pace: 12s; --on: 0.8s; }
.pgs-light.is-3 { --at: 92%; --tone: var(--glow-2-rgb); --from: 34deg; --to: 10deg; --pace: 10s; --on: 1.1s; }
.pgs-word, .pgs-letter { display: inline-block; transform-origin: 50% 100%; }
/* Partida en letras, la edición no puede ser una fila con separación: también vale con «reducir movimiento». */
.pgs[${PAGEANT_MOTION_ATTRIBUTE}] .pgs-title .pgs-title-edition:has(.pgs-letter) { display: block; }
/* El nombre gigante que se desliza antes del pie. */
.pgs-kinetic { position: relative; overflow: hidden; padding: clamp(2.5rem, 6vw, 5rem) 0; background: var(--night); border-top: 1px solid var(--line-night); }
.pgs-kinetic-track { display: flex; width: max-content; }
.pgs-kinetic-item { display: inline-flex; align-items: center; gap: 0.28em; padding-right: 0.28em; font-family: var(--display); font-size: clamp(3.4rem, 12.5vw, 12rem); font-weight: 700; line-height: 1.1; letter-spacing: -0.045em; text-transform: uppercase; white-space: nowrap; color: var(--on-night); }
.pgs-kinetic-item:nth-child(even) { color: transparent; -webkit-text-stroke: 1.5px color-mix(in srgb, var(--a) 62%, transparent); }
.pgs-kinetic-item svg { flex: none; width: 0.5em; height: 0.5em; color: ${SPARK}; -webkit-text-stroke: 0; }

@media (prefers-reduced-motion: no-preference) {
  /* ── Entrada: se encienden los focos y el nombre se levanta letra por letra ── */
  ${S} .pgs-light { animation: pgs-show-on 1.8s var(--on) ease forwards, pgs-show-sweep var(--pace) ease-in-out infinite alternate; }
  @keyframes pgs-show-on { 0% { opacity: 0; } 30% { opacity: 0.75; } 42% { opacity: 0.25; } 100% { opacity: 0.8; } }
  @keyframes pgs-show-sweep { from { transform: rotate(var(--from)); } to { transform: rotate(var(--to)); } }
  ${S} :is(.pgs-title-main, .pgs-title-edition):has(.pgs-letter) { animation: none; opacity: 1; transform: none; perspective: 50rem; }
  /* El degradado pasa a cada letra: con el fondo recortado en la línea completa, el navegador encima las letras que se mueven. */
  ${S} .pgs-title-main:has(.pgs-letter) { background: none; color: #fff; }
  ${S} .pgs-title-main .pgs-letter { padding: 0.16em 0.07em; margin: -0.16em -0.07em; background: linear-gradient(178deg, #fff 38%, #dcdcf0 56%, #9ba0cc 80%); -webkit-background-clip: text; background-clip: text; color: transparent; }
  ${S} .pgs-letter { animation: pgs-show-letter 1s calc(0.35s + min(var(--i), 22) * 0.06s) var(--ease) backwards; }
  @keyframes pgs-show-letter { from { opacity: 0; transform: translateY(0.6em) rotateX(-88deg) scale(0.9); } }
  /* Con los focos en movimiento, la cinta de luz se queda quieta (se funde con el fondo en una sola capa) y el velo va detrás de ellos: cada capa del ancho de la pantalla cuesta en todos los cuadros. */
  ${S} .pgs-fest-ribbon { animation: none; will-change: auto; }
  ${S} .pgs-fest-sky > .pgs-lights { z-index: 1; }
  ${S} .pgs-fest-glow { animation: pgs-show-flash 2.4s 0.2s var(--ease) backwards; }
  @keyframes pgs-show-flash { 0% { opacity: 0; transform: scale(0.5); } 62% { opacity: 1; transform: scale(1.42); } 100% { opacity: 1; transform: none; } }
  ${S} .pgs-fest-star > .pgs-fest-tiara { animation: pgs-show-crown 1.3s 1.35s var(--ease) backwards; }
  @keyframes pgs-show-crown { 0% { opacity: 0; transform: translateY(-2.6rem) rotate(-16deg) scale(1.3); } 62% { opacity: 1; transform: translateY(0.25rem) rotate(4deg); } 82% { transform: translateY(-0.1rem) rotate(-1.5deg); } 100% { transform: none; } }
  ${S} .pgs-fest-star > .pgs-fest-logo { animation: pgs-show-emblem 1.7s 0.25s var(--ease) backwards; }
  @keyframes pgs-show-emblem { 0% { opacity: 0; transform: scale(0.4) rotate(-45deg); } 60% { opacity: 1; transform: scale(1.06) rotate(3deg); } 100% { transform: none; } }
  ${S} .pgs-count-value { animation: pgs-show-tick 0.5s var(--ease) backwards; }
  @keyframes pgs-show-tick { from { opacity: 0.1; transform: translateY(0.35em) scale(0.92); } }
  /* El botón principal llama solo: cada tanto lo cruza un brillo. */
  ${S} .pgs-hero-ctas .pgs-btn.is-gold::after { animation: pgs-show-shine 5.5s 3s ease-in-out infinite; }
  @keyframes pgs-show-shine { 0%, 74% { transform: translateX(-120%); } 100% { transform: translateX(120%); } }

  /* ── Lo que aparece al bajar ── */
  ${M} :is(.pgs-section-head, .pgs-about-head, .pgs-faq-head, .pgs-vote-head, .pgs-host-row)[data-reveal] { transform: none; transition-duration: 0.6s; }
  ${S} :is(.pgs-h2, .pgs-h3, .pgs-host-name):has(.pgs-word) { perspective: 50rem; }
  /* Lo mismo con la palabra dorada de «Gala»: el metal pasa a cada palabra. */
  ${S}:not([data-look='festival']) :is(.pgs-h2, .pgs-h3) em:has(.pgs-word) { background: none; }
  ${S}:not([data-look='festival']) :is(.pgs-h2, .pgs-h3) em .pgs-word { padding: 0.16em 0.06em; margin: -0.16em -0.06em; background: linear-gradient(100deg, var(--a-bright) 0%, var(--a) 45%, var(--a-mid) 100%); -webkit-background-clip: text; background-clip: text; }
  ${S}:not([data-look='festival']) .pgs-lead .pgs-h3 em .pgs-word { background: linear-gradient(100deg, var(--a-mid), var(--a-deep)); -webkit-background-clip: text; background-clip: text; }
  ${M} [data-reveal] .pgs-word { opacity: 0; transform: translateY(0.75em) rotateX(-70deg); transition: opacity 0.7s var(--ease), transform 1s var(--ease); transition-delay: calc(0.12s + min(var(--i), 12) * 0.08s); }
  ${M} [data-reveal][data-in] .pgs-word { opacity: 1; transform: none; }
  ${M} [data-reveal] .pgs-kicker-rule { transform: scaleX(0); transform-origin: 0 50%; transition: transform 1.2s 0.25s var(--ease); }
  ${M} [data-reveal][data-in] .pgs-kicker-rule { transform: none; }
  ${M} .pgs-prose[data-reveal] { transform: translateY(3.4rem); transition: opacity 1.2s 0.2s var(--ease), transform 1.4s 0.2s var(--ease); }
  ${M} .pgs-prose[data-reveal][data-in] { transform: none; }

  ${M} ${CAST} { opacity: 1; transform: none; transition: none; }
  ${M} ${CAST}:not([data-in]) > * { opacity: 0; }
  ${M} ${CAST}[data-in] > * { animation: pgs-show-enter 1s var(--ease) backwards; }
  ${cascade(`${M} ${CAST}[data-in]`, 95)}
  @keyframes pgs-show-enter { from { opacity: 0; transform: perspective(60rem) translateY(2.6rem) rotateX(-24deg) scale(0.96); } }
  ${M} .pgs-steps[data-in] .pgs-steps-num { animation: pgs-show-stamp 0.9s 0.35s var(--ease) backwards; }
  @keyframes pgs-show-stamp { from { opacity: 0; transform: scale(2.2) rotate(-90deg); } }
  ${M} :is(.pgs-grid > li, .pgs-package)[data-reveal]:not([data-in]) { transform: perspective(60rem) translateY(3rem) rotateY(-20deg) scale(0.94); }
  ${M} .pgs-callout[data-reveal]:not([data-in]) { transform: perspective(60rem) translateY(2rem) rotateX(-18deg); }
  ${M} .pgs-lead[data-reveal]::before { transform: scaleX(0); transform-origin: 0 50%; transition: transform 1.4s 0.3s var(--ease); }
  ${M} .pgs-lead[data-reveal][data-in]::before { transform: none; }
  ${M} .pgs-gala-date[data-in] .pgs-gala-num { animation: pgs-show-letter 1.2s var(--ease) backwards; transform-origin: 50% 100%; }
  ${M} .pgs-gala-date[data-in] .pgs-gala-month { animation: pgs-show-enter 1s 0.35s var(--ease) backwards; }

  /* Fotos: se abren en forma de estrella; la corona cae al final. */
  ${M} [data-reveal]:not([data-in]) ${PHOTO} { opacity: 0; }
  ${M} [data-reveal][data-in] ${PHOTO} { animation: pgs-show-iris 1.5s 0.1s cubic-bezier(0.6, 0, 0.2, 1) backwards; }
  @keyframes pgs-show-iris { from { clip-path: ${starIris(0, -60)}; } 55% { clip-path: ${starIris(46, -18)}; } to { clip-path: ${starIris(STAR_IRIS_OPEN)}; } }
  ${M} [data-reveal]:not([data-in]) :is(.pgs-hof-crown, .pgs-winner-crown) { opacity: 0; }
  ${M} [data-reveal][data-in] :is(.pgs-hof-crown, .pgs-winner-crown) { animation: pgs-show-crown 1.3s 0.9s var(--ease) backwards; }

  /* Franja del evento anfitrión: la cruza un haz de luz. */
  ${S} .pgs-host { overflow: hidden; }
  ${S} .pgs-host::after { content: ''; position: absolute; top: -40%; bottom: -40%; left: 0; width: 26rem; pointer-events: none; background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--a-bright) 17%, transparent), transparent); transform: translateX(-32rem) rotate(18deg); animation: pgs-show-beam 8s 1s ease-in-out infinite; }
  @keyframes pgs-show-beam { 0% { transform: translateX(-32rem) rotate(18deg); } 55%, 100% { transform: translateX(110vw) rotate(18deg); } }
  ${S} .pgs-kinetic-track { animation: pgs-marquee 70s linear infinite; }

  /* Preguntas y fichas que se despliegan con altura real. */
  @supports (interpolate-size: allow-keywords) {
    ${S} .pgs-faq-item { interpolate-size: allow-keywords; }
    ${S} .pgs-faq-item::details-content { height: 0; opacity: 0; overflow: clip; transition: height 0.55s var(--ease), opacity 0.55s var(--ease), content-visibility 0.55s allow-discrete; }
    ${S} .pgs-faq-item[open]::details-content { height: auto; opacity: 1; }
  }
  ${S} :is(.pgs-package-body, .pgs-director-highlights):not([hidden]) > * { animation: pgs-rise 0.6s var(--ease) backwards; }
  @supports (view-transition-name: none) {
    ${S} :is(.pgs-dialog-overlay, .pgs-dialog) { animation: none; opacity: 1; }
  }
  ${S} .pgs-dialog-body > * { animation: pgs-show-enter 0.8s var(--ease) backwards; }
  ${cascade(`${S} .pgs-dialog-body`, 60, 160)}

  /* ── La luz sigue al puntero ── */
  @media (hover: hover) {
    ${S} .pgs-callout { position: relative; }
    ${S} ${LIT}::after { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; opacity: 0; transition: opacity 0.6s var(--ease); background: radial-gradient(20rem circle at var(--mx, 50%) var(--my, 50%), color-mix(in srgb, var(--a) 20%, transparent), transparent 72%); }
    ${S} ${LIT}:hover::after { opacity: 1; }
    ${S} :is(.pgs-steps > li, .pgs-package) { transition: opacity 1s var(--ease), transform 0.5s var(--ease), border-color 0.5s, box-shadow 0.5s; }
    ${S} .pgs-steps > li:hover, ${S} .pgs-package:hover { transform: perspective(60rem) rotateX(calc(var(--ty, 0) * -4deg)) rotateY(calc(var(--tx, 0) * 5deg)) translateY(-5px); }
    ${S} :is(.pgs-card-photo, .pgs-hof-card-photo) { transition: transform 0.6s var(--ease), box-shadow 0.6s var(--ease); }
    ${S} :is(.pgs-card:hover .pgs-card-photo, .pgs-hof-card:hover .pgs-hof-card-photo) { transform: perspective(48rem) rotateX(calc(var(--ty, 0) * -8deg)) rotateY(calc(var(--tx, 0) * 11deg)) scale(1.03); box-shadow: 0 34px 70px -34px color-mix(in srgb, var(--a) 80%, transparent); }
    ${S} :is(.pgs-card-photo, .pgs-hof-card-photo)::before { content: ''; position: absolute; inset: 0; z-index: 2; pointer-events: none; opacity: 0; transition: opacity 0.5s var(--ease); background: radial-gradient(60% 46% at var(--mx, 50%) var(--my, 50%), rgba(255, 255, 255, 0.34), transparent 70%); }
    ${S} :is(.pgs-card:hover .pgs-card-photo, .pgs-hof-card:hover .pgs-hof-card-photo)::before { opacity: 1; }
    ${S} .pgs-btn.is-gold { translate: calc(var(--tx, 0) * 6px) calc(var(--ty, 0) * 4px); transition: translate 0.5s var(--ease), transform 0.4s var(--ease), box-shadow 0.4s var(--ease); }
    ${S} .pgs-partner { transition: transform 0.6s var(--ease); }
    ${S} .pgs-partner:hover { transform: perspective(40rem) rotateX(calc(var(--ty, 0) * -10deg)) rotateY(calc(var(--tx, 0) * 12deg)) scale(1.05); }
  }

  /* ── Atado al scroll ── */
  @supports (animation-timeline: view()) {
    /* Se atraviesa la estrella: crece, gira media punta (queda igual a sí misma) y se apaga mientras sube lo que sigue. */
    ${S} .pgs-hero { view-timeline: --pgs-hero block; }
    ${S} .pgs-fest-star { animation: pgs-show-through linear both; animation-timeline: --pgs-hero; animation-range: exit-crossing 0% exit-crossing 100%; }
    @keyframes pgs-show-through { 60% { opacity: 0.75; } 85%, to { scale: 1.5; rotate: 45deg; translate: 0 24%; opacity: 0; } }
    @media (min-width: 900px) {
      ${S} .pgs-hero-copy { animation: pgs-show-leave linear both; animation-timeline: --pgs-hero; animation-range: exit-crossing 12% exit-crossing 92%; }
      @keyframes pgs-show-leave { to { translate: 0 5rem; opacity: 0; } }
    }
    ${S} .pgs-section.is-deep { view-timeline: --pgs-scene block; }
    ${S}[data-look='festival'] .pgs-section.is-deep::after { animation: pgs-show-wheel linear both; animation-timeline: --pgs-scene; }
    @keyframes pgs-show-wheel { from { rotate: -50deg; } to { rotate: 60deg; } }
    ${S} .pgs-kinetic { view-timeline: --pgs-kinetic block; }
    ${S} .pgs-kinetic-track { animation: pgs-show-glide linear both; animation-timeline: --pgs-kinetic; }
    @keyframes pgs-show-glide { from { transform: translateX(-4vw); } to { transform: translateX(-62vw); } }
    ${S} .pgs-thread { display: block; position: fixed; inset: 0 0 auto; z-index: 41; height: 2px; pointer-events: none; }
    ${S} .pgs-thread-line { position: absolute; inset: 0; transform-origin: 0 50%; background: linear-gradient(90deg, var(--a-mid), var(--a), ${SPARK}); animation: pgs-show-fill linear both; animation-timeline: scroll(root); }
    @keyframes pgs-show-fill { from { transform: scaleX(0); } }
    ${S} .pgs-thread-tip { position: absolute; top: -8px; left: -9px; width: 18px; height: 18px; background: ${STAR_MASK} center / contain no-repeat; animation: pgs-show-ride linear both; animation-timeline: scroll(root); }
    @keyframes pgs-show-ride { from { transform: translateX(0) rotate(0deg); opacity: 0; } 3% { opacity: 1; } to { transform: translateX(100vw) rotate(1080deg); } }
  }
}

/* ── Telón: pseudo-elementos de la transición de vista (viven en <html>, por eso van con su propia marca) ── */
.pgs-cut-edge { position: fixed; inset: 0; z-index: 60; pointer-events: none; view-transition-name: pgs-cut-edge; background: linear-gradient(120deg, var(--a-mid), var(--a) 40%, ${SPARK} 75%, var(--a-bright)); }
html[data-pgs-cut='star']::view-transition-old(root), html[data-pgs-cut='star']::view-transition-new(root), html[data-pgs-cut='star']::view-transition-new(pgs-cut-edge) { animation: none; mix-blend-mode: normal; }
html[data-pgs-cut='portrait']::view-transition-group(pgs-portrait) { animation-duration: 0.7s; animation-timing-function: cubic-bezier(0.65, 0, 0.2, 1); }
html[data-pgs-cut='portrait']::view-transition-old(pgs-portrait), html[data-pgs-cut='portrait']::view-transition-new(pgs-portrait) { width: 100%; height: 100%; object-fit: cover; }
html[data-pgs-cut='portrait']::view-transition-old(root), html[data-pgs-cut='portrait']::view-transition-new(root) { animation-duration: 0.45s; }
`);
