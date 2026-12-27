import type { SitePageTransition } from '@/lib/web-sites/theme';
import { SITE_FX_CSS } from './site-css-fx';

/**
 * CSS estático del renderizador de sitios. Va en un <style> con contenido
 * CONSTANTE: nada del usuario entra acá (los colores y medidas del tema llegan
 * como variables `--ws-*` validadas en el atributo `style` del contenedor raíz).
 *
 * Solo lo que Tailwind no expresa bien: tonos de franja (variables locales
 * `--s-*`), estilos de botón según el tema, animaciones al bajar con
 * `animation-timeline: view()` y el espaciado por sección. El resto de la
 * maquetación va con utilidades de Tailwind y container queries (`@2xl:`…), de
 * modo que la vista "celular" del editor se ve como un celular real.
 *
 * Sin comillas, `>` ni `&` a propósito: React pinta el texto de un <style> tal
 * cual y así el contenido es idéntico en servidor y navegador.
 */
const SITE_BASE_CSS = `
.ws-root{font-family:var(--ws-font);background-color:var(--ws-bg);color:var(--ws-text);font-feature-settings:normal;line-height:1.65;overflow-x:clip;overflow-wrap:break-word;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility}
.ws-root :focus-visible{outline:2px solid var(--s-mark,var(--ws-accent));outline-offset:3px}

.ws-tone-default{--s-bg:var(--ws-bg);--s-fg:var(--ws-text);--s-muted:var(--ws-muted);--s-line:var(--ws-border);--s-card:color-mix(in srgb,var(--ws-text) 4%,var(--ws-bg));--s-mark:var(--ws-mark-default);--s-btn:var(--ws-btn-default);--s-btn-fg:var(--ws-btn-default-fg);color:var(--s-fg)}
.ws-tone-muted{--s-bg:color-mix(in srgb,var(--ws-text) 5%,var(--ws-bg));--s-fg:var(--ws-text);--s-muted:var(--ws-muted);--s-line:var(--ws-border);--s-card:var(--ws-bg);--s-mark:var(--ws-mark-default);--s-btn:var(--ws-btn-default);--s-btn-fg:var(--ws-btn-default-fg);color:var(--s-fg)}
.ws-tone-primary{--s-bg:var(--ws-primary);--s-fg:var(--ws-on-primary);--s-muted:color-mix(in srgb,var(--ws-on-primary) 78%,transparent);--s-line:color-mix(in srgb,var(--ws-on-primary) 24%,transparent);--s-card:color-mix(in srgb,var(--ws-on-primary) 8%,var(--ws-primary));--s-mark:var(--ws-mark-primary);--s-btn:var(--ws-btn-primary);--s-btn-fg:var(--ws-btn-primary-fg);color:var(--s-fg)}
.ws-tone-accent{--s-bg:var(--ws-accent);--s-fg:var(--ws-on-accent);--s-muted:color-mix(in srgb,var(--ws-on-accent) 80%,transparent);--s-line:color-mix(in srgb,var(--ws-on-accent) 26%,transparent);--s-card:color-mix(in srgb,var(--ws-on-accent) 10%,var(--ws-accent));--s-mark:var(--ws-on-accent);--s-btn:var(--ws-btn-accent);--s-btn-fg:var(--ws-btn-accent-fg);color:var(--s-fg)}
.ws-tone-dark{--s-bg:var(--ws-dark);--s-fg:var(--ws-on-dark);--s-muted:color-mix(in srgb,var(--ws-on-dark) 74%,transparent);--s-line:color-mix(in srgb,var(--ws-on-dark) 20%,transparent);--s-card:color-mix(in srgb,var(--ws-on-dark) 7%,var(--ws-dark));--s-mark:var(--ws-mark-dark);--s-btn:var(--ws-btn-dark);--s-btn-fg:var(--ws-btn-dark-fg);color:var(--s-fg)}
.ws-bg{background-color:var(--s-bg)}
.ws-glass{background-color:color-mix(in srgb,var(--ws-bg) 86%,transparent);-webkit-backdrop-filter:saturate(1.4) blur(14px);backdrop-filter:saturate(1.4) blur(14px)}
.ws-scrim{background-color:var(--ws-dark)}

.ws-section{position:relative;scroll-margin-top:5rem;padding-top:var(--ws-py,0px);padding-bottom:calc(var(--ws-py,0px) + var(--ws-shape-pad,0px))}
.ws-sp-none{--ws-py:0px}
.ws-sp-xs{--ws-py:1.1rem}
.ws-sp-sm{--ws-py:calc(var(--ws-section-y) * .5)}
.ws-sp-md{--ws-py:var(--ws-section-y)}
.ws-sp-lg{--ws-py:calc(var(--ws-section-y) * 1.6)}
.ws-sp-hero{--ws-py:calc(var(--ws-section-y) * 1.5)}
@container (min-width:42rem){
.ws-sp-sm{--ws-py:calc(var(--ws-section-y-lg) * .5)}
.ws-sp-md{--ws-py:var(--ws-section-y-lg)}
.ws-sp-lg{--ws-py:calc(var(--ws-section-y-lg) * 1.6)}
.ws-sp-hero{--ws-py:calc(var(--ws-section-y-lg) * 1.5)}
}
.ws-under-header{padding-top:calc(var(--ws-section-y) * 1.5 + 4.5rem)}
@container (min-width:42rem){
.ws-under-header{padding-top:calc(var(--ws-section-y-lg) * 1.5 + 5rem)}
}
.ws-has-shape{--ws-shape-pad:2.5rem}
@container (min-width:42rem){
.ws-has-shape{--ws-shape-pad:4.5rem}
}

.ws-h{font-family:var(--ws-heading-font);text-transform:var(--ws-heading-case);letter-spacing:var(--ws-heading-spacing);line-height:1.12;font-weight:var(--ws-heading-weight,700);text-wrap:balance}
.ws-root .truncate{white-space:nowrap}
.ws-root .grid{grid-auto-columns:minmax(0,1fr)}
.ws-fit{container-type:inline-size}
.ws-t-hero{font-size:clamp(calc(1.4rem * min(1, var(--ws-fit,1))),calc(10.5cqi * var(--ws-fit,1)),4.4rem)}
.ws-t-xl{font-size:clamp(1.5rem,calc(10cqi * var(--ws-fit,1)),7.25rem);line-height:1.02}
.ws-t-lg{font-size:clamp(1.35rem,calc(9.5cqi * var(--ws-fit,1)),3.1rem)}
.ws-t-2{font-size:clamp(1.3rem,calc(8.5cqi * var(--ws-fit,1)),2.5rem)}
.ws-t-quote{font-size:clamp(1.25rem,calc(7cqi * var(--ws-fit,1)),2.9rem);line-height:1.2}
.ws-t-price{font-size:clamp(1.25rem,calc(16cqi * var(--ws-fit,1)),3rem);line-height:1.05}
.ws-t-price-inline{font-size:calc(1.75rem * min(1,var(--ws-fit,1)))}
@container (min-width:672px){.ws-t-price-inline{font-size:calc(1.875rem * min(1,var(--ws-fit,1)))}}
.ws-t-stat{font-size:clamp(1.25rem,calc(19cqi * var(--ws-fit,1)),3.9rem);line-height:1}
.ws-eyebrow{font-size:.78rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--s-mark)}
.ws-muted{color:var(--s-muted)}
.ws-card{background-color:var(--s-card);border:1px solid var(--s-line);border-radius:var(--ws-radius);transition:transform .2s ease,box-shadow .2s ease,border-color .2s ease}
.ws-root:not([data-hover]) .ws-card-hover:hover,.ws-root[data-hover=lift] .ws-card-hover:hover{transform:translateY(-3px);box-shadow:0 18px 40px -24px rgb(0 0 0 / .5);border-color:color-mix(in srgb,var(--s-mark) 55%,var(--s-line))}
.ws-pill{display:inline-flex;align-items:center;padding:.1rem .6rem;border-radius:999px;font-size:.72rem;font-weight:700;letter-spacing:.03em;line-height:1.5;color:var(--s-fg);background-color:color-mix(in srgb,var(--s-mark) 16%,transparent);border:1px solid color-mix(in srgb,var(--s-mark) 40%,transparent)}
.ws-icon-tile{display:inline-flex;align-items:center;justify-content:center;width:3rem;height:3rem;border-radius:var(--ws-radius);color:var(--s-mark);background-color:color-mix(in srgb,var(--s-mark) 14%,transparent)}
.ws-star{color:var(--s-mark)}
.ws-star-off{color:color-mix(in srgb,var(--s-fg) 25%,transparent)}
.ws-logo{filter:grayscale(1);opacity:.65;transition:filter .2s ease,opacity .2s ease}
.ws-logo-link:hover .ws-logo,.ws-logo-link:focus-visible .ws-logo,.ws-logo:hover{filter:none;opacity:1}
.ws-logo.ws-logo-color{filter:none;opacity:1}
.ws-carousel{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--s-fg) 35%,transparent) transparent}

.ws-root[data-card=shadow] .ws-card{border-color:transparent;box-shadow:0 1px 2px rgb(0 0 0 / .06),0 14px 34px -16px rgb(0 0 0 / .3)}
.ws-root[data-card=flat] .ws-card{border-color:transparent;box-shadow:none}
.ws-root[data-card=brutal] .ws-card{border:2px solid var(--s-fg);box-shadow:5px 5px 0 var(--s-fg)}
.ws-root[data-card=brutal] .ws-card-hover:hover{transform:translate(-2px,-2px);box-shadow:7px 7px 0 var(--s-fg)}
.ws-root[data-card=glass] .ws-card{background-color:color-mix(in srgb,var(--s-fg) 6%,transparent);border-color:color-mix(in srgb,var(--s-fg) 16%,transparent);box-shadow:inset 0 1px 0 color-mix(in srgb,var(--s-fg) 10%,transparent)}
.ws-root .ws-card.ws-backdrop-shade{background-color:color-mix(in srgb,var(--s-card) 78%,#000)}
.ws-root .ws-card.ws-backdrop-dark{background-color:#15171c;color:#f4f4f5}

.ws-fx{position:absolute;inset:0;pointer-events:none}
.ws-fx-gradient{background-image:radial-gradient(55% 75% at 0% 0%,color-mix(in srgb,var(--ws-accent) 34%,transparent),transparent 70%),radial-gradient(50% 70% at 100% 100%,color-mix(in srgb,var(--ws-accent) 26%,transparent),transparent 70%),linear-gradient(140deg,color-mix(in oklab,var(--s-bg) 88%,var(--ws-accent)),var(--s-bg) 60%)}
.ws-fx-soft{background-image:radial-gradient(65% 85% at 8% 0%,color-mix(in srgb,var(--ws-accent) 13%,transparent),transparent 70%),radial-gradient(55% 75% at 100% 100%,color-mix(in srgb,var(--ws-primary) 10%,transparent),transparent 70%)}
.ws-pattern{position:absolute;inset:0;pointer-events:none;-webkit-mask-image:radial-gradient(ellipse 80% 70% at 50% 50%,#000 30%,transparent 80%);mask-image:radial-gradient(ellipse 80% 70% at 50% 50%,#000 30%,transparent 80%)}
.ws-pat-dots{background-image:radial-gradient(color-mix(in srgb,var(--s-fg) 22%,transparent) 1.2px,transparent 1.6px);background-size:22px 22px}
.ws-pat-grid{background-image:linear-gradient(color-mix(in srgb,var(--s-fg) 9%,transparent) 1px,transparent 1px),linear-gradient(90deg,color-mix(in srgb,var(--s-fg) 9%,transparent) 1px,transparent 1px);background-size:44px 44px}
.ws-pat-diagonal{background-image:repeating-linear-gradient(45deg,color-mix(in srgb,var(--s-fg) 8%,transparent) 0 1px,transparent 1px 14px)}
.ws-pat-rings{background-image:repeating-radial-gradient(circle at 100% 0%,transparent 0 26px,color-mix(in srgb,var(--s-fg) 9%,transparent) 26px 27px)}
.ws-petals{position:absolute;inset:0;overflow:hidden;pointer-events:none;container-type:size}
.ws-petal{position:absolute;left:var(--x);top:-6%;width:var(--s);height:calc(var(--s)*0.82);border-radius:100% 0 100% 0;opacity:0;will-change:transform,opacity;animation:ws-petal-fall var(--t) linear var(--d) infinite}
.ws-petal-0{background-image:linear-gradient(135deg,color-mix(in srgb,var(--ws-accent) 85%,#fff),color-mix(in srgb,var(--ws-accent) 55%,#fff))}
.ws-petal-1{background-image:linear-gradient(135deg,#fde2ec,color-mix(in srgb,var(--ws-accent) 40%,#fff))}
.ws-petal-2{background-image:linear-gradient(135deg,#f6e3a8,#d9b45a)}
.ws-glint{position:absolute;left:var(--x);top:var(--y);width:5px;height:5px;border-radius:50%;background:#f3d98b;box-shadow:0 0 8px 2px color-mix(in srgb,#e8c463 70%,transparent);opacity:0;animation:ws-glint 4.2s ease-in-out var(--d) infinite}
.ws-petals[data-offscreen] .ws-petal,.ws-petals[data-offscreen] .ws-glint,.ws-root[data-still] .ws-petal,.ws-root[data-still] .ws-glint{animation-play-state:paused}
@keyframes ws-petal-fall{0%{opacity:0;transform:translate3d(0,0,0) rotate(0deg)}8%{opacity:.85}50%{transform:translate3d(var(--dx),56cqh,0) rotate(200deg)}92%{opacity:.75}100%{opacity:0;transform:translate3d(0,112cqh,0) rotate(400deg)}}
@keyframes ws-glint{0%,100%{opacity:0;transform:scale(.4)}50%{opacity:.95;transform:scale(1.15)}}
@media (prefers-reduced-motion:reduce){
.ws-petal{animation:none;opacity:.55;top:calc(var(--y)*1%)}
.ws-glint{animation:none;opacity:.6}
}
.ws-shape{position:absolute;left:0;right:0;bottom:-1px;height:2.6rem;line-height:0;pointer-events:none;z-index:1}
.ws-shape svg{display:block;width:100%;height:100%;fill:var(--s-bg)}
@container (min-width:42rem){
.ws-shape{height:4.6rem}
}
.ws-ph{display:flex;align-items:center;justify-content:center;background-image:linear-gradient(135deg,color-mix(in srgb,var(--s-fg) 12%,transparent),color-mix(in srgb,var(--s-mark) 24%,transparent));color:color-mix(in srgb,var(--s-fg) 45%,transparent)}

.ws-polaroid{background-color:#fff;color:#1f2933;padding:.7rem .7rem 0;border-radius:3px;box-shadow:0 18px 40px -22px rgb(0 0 0 / .55)}
.ws-arch{border-radius:9999px 9999px var(--ws-radius) var(--ws-radius)}
.ws-frame{padding:.6rem;border:1px solid var(--s-mark);border-radius:calc(var(--ws-radius) * 1.3)}
.ws-offset{position:absolute;inset:0;transform:translate(1rem,1rem);border-radius:calc(var(--ws-radius) * 1.4);background-color:var(--s-mark);opacity:.9}
.ws-rule{height:1px;background-image:linear-gradient(90deg,transparent,var(--s-mark),transparent)}
.ws-num{font-variant-numeric:tabular-nums;color:var(--s-mark)}
.ws-outline-text{-webkit-text-fill-color:transparent;-webkit-text-stroke:1.5px currentColor}
@supports not (-webkit-text-stroke:1px) {
.ws-outline-text{-webkit-text-fill-color:currentColor}
}

.ws-marquee{position:relative;overflow:hidden}
.ws-marquee-track{display:flex;width:max-content;animation:ws-marquee var(--ws-mq,38s) linear infinite}
.ws-marquee:has(a:hover) .ws-marquee-track,.ws-marquee:has(:focus-visible) .ws-marquee-track,.ws-marquee[data-offscreen] .ws-marquee-track{animation-play-state:paused}
.ws-marquee-fade{position:absolute;top:0;bottom:0;width:12%;pointer-events:none;z-index:1}
.ws-marquee-fade-l{left:0;background-image:linear-gradient(90deg,var(--s-bg),transparent)}
.ws-marquee-fade-r{right:0;background-image:linear-gradient(270deg,var(--s-bg),transparent)}
@keyframes ws-marquee{from{transform:translate3d(0,0,0)}to{transform:translate3d(-50%,0,0)}}
@media (prefers-reduced-motion:reduce){
.ws-marquee-track{animation:none;width:auto;flex-wrap:wrap;justify-content:center}
.ws-marquee-group{flex-wrap:wrap;justify-content:center;flex-shrink:1;min-width:0;max-width:100%;padding-right:0;row-gap:1.5rem}
.ws-marquee-group>*{max-width:100%;white-space:normal;overflow-wrap:anywhere}
.ws-marquee-dup,.ws-marquee-fade{display:none}
}
.ws-root[data-still] .ws-marquee-track{animation:none}

.ws-ba{position:relative;overflow:hidden;touch-action:pan-y;--ws-ba:50%}
.ws-ba-after{position:absolute;inset:0;clip-path:inset(0 0 0 var(--ws-ba))}
.ws-ba-handle{position:absolute;top:0;bottom:0;left:var(--ws-ba);width:3px;margin-left:-1.5px;background-color:#fff;box-shadow:0 0 0 1px rgb(0 0 0 / .25);pointer-events:none}
.ws-ba-knob{position:absolute;top:50%;left:50%;display:flex;align-items:center;justify-content:center;width:2.6rem;height:2.6rem;margin:-1.3rem 0 0 -1.3rem;border-radius:999px;background-color:#fff;color:#111;box-shadow:0 6px 18px rgb(0 0 0 / .35)}
.ws-ba-range{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize}
.ws-ba:has(.ws-ba-range:focus-visible){outline:3px solid var(--s-mark);outline-offset:3px}
.ws-ba-tag{position:absolute;top:.75rem;padding:.2rem .6rem;border-radius:999px;font-size:.75rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#fff;background-color:rgb(0 0 0 / .55);pointer-events:none}

.ws-tab{cursor:pointer;border:0;background:none;font:inherit;color:var(--s-muted);transition:color .15s ease,background-color .15s ease,box-shadow .15s ease}
.ws-tab:hover{color:var(--s-fg)}
.ws-tab[aria-selected=true]{color:var(--s-fg)}
.ws-tabs-top .ws-tab[aria-selected=true]{box-shadow:inset 0 -3px 0 var(--s-mark)}
.ws-tabs-side .ws-tab[aria-selected=true]{background-color:color-mix(in srgb,var(--s-mark) 14%,transparent);box-shadow:inset 3px 0 0 var(--s-mark)}
.ws-tabs-pills .ws-tab[aria-selected=true]{background-color:var(--s-btn);color:var(--s-btn-fg)}

.ws-cbtn{display:inline-flex;align-items:center;justify-content:center;width:2.75rem;height:2.75rem;border-radius:999px;border:1px solid var(--s-line);background-color:var(--s-card);color:var(--s-fg);cursor:pointer;transition:opacity .15s ease,transform .15s ease}
.ws-cbtn:hover{transform:translateY(-1px)}
.ws-cbtn:disabled{opacity:.35;cursor:default;transform:none}

/* Portada «Vitrina» (como la de un canal de TV): diapositivas apiladas que se funden y pestañas con barra de avance abajo. */
.ws-under-header[data-ws-variant=showcase]{padding-top:0}
.ws-show{position:relative;isolation:isolate;overflow:clip;text-align:left}
.ws-show-stack{display:grid;touch-action:pan-y}
.ws-show-slide{grid-area:1/1;position:relative;display:flex;flex-direction:column;opacity:0;visibility:hidden}
.ws-show-slide[data-active]{opacity:1;visibility:visible;z-index:1}
.ws-show-media{position:relative;flex:1 0 auto;min-height:75cqi;overflow:clip;background-color:var(--ws-dark)}
.ws-show-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 24%;transform-origin:60% 40%}
.ws-show-shade{position:absolute;inset:0;pointer-events:none;background-image:linear-gradient(to top,var(--ws-dark) 0,color-mix(in srgb,var(--ws-dark) 55%,transparent) 22%,transparent 50%),linear-gradient(to bottom,color-mix(in srgb,var(--ws-dark) 60%,transparent) 0,transparent 32%)}
.ws-show-copy{position:relative;z-index:1;flex:none;display:flex;flex-direction:column;justify-content:flex-start;width:100%;max-width:var(--ws-max);margin:-2.25rem auto 0;padding:0 1.25rem 5.5rem}
@container (min-width:48rem){
.ws-show-slide{min-height:max(34rem,min(88svh,58rem))}
.ws-show-media{position:absolute;inset:0;min-height:0}
.ws-show-copy{flex:1 1 auto}
.ws-show-shade{background-image:linear-gradient(to top,color-mix(in srgb,var(--ws-dark) 94%,transparent) 0,color-mix(in srgb,var(--ws-dark) 62%,transparent) 34%,color-mix(in srgb,var(--ws-dark) 8%,transparent) 68%,color-mix(in srgb,var(--ws-dark) 45%,transparent) 100%),linear-gradient(to right,color-mix(in srgb,var(--ws-dark) 70%,transparent),transparent 62%)}
.ws-show-copy{justify-content:flex-end;margin-top:0;padding:8rem 2rem 10.5rem}
}
.ws-show-chip{display:inline-flex;align-items:center;gap:.55rem;padding:.4rem .85rem;font-size:.74rem;font-weight:700;line-height:1.2;letter-spacing:.16em;text-transform:uppercase;border-radius:calc(var(--ws-radius) * .6);background-color:var(--ws-accent);color:var(--ws-on-accent);box-shadow:0 10px 30px -12px color-mix(in srgb,var(--ws-accent) 85%,transparent)}
.ws-show-dot{width:.5rem;height:.5rem;flex:none;border-radius:999px;background-color:currentColor}
.ws-show-nav{position:absolute;inset-inline:0;bottom:0;z-index:2;padding-bottom:1.4rem;background-color:transparent}
@container (min-width:42rem){.ws-show-nav{padding-bottom:2rem}}
.ws-show-tab{display:block;width:100%;padding:1rem 0 .5rem;text-align:left;color:var(--s-fg);cursor:pointer;opacity:.72;transition:opacity .2s ease}
.ws-show-tab:hover,.ws-show-tab:focus-visible,.ws-show-tab[aria-current=true]{opacity:1}
.ws-show-tab:focus-visible{outline:2px solid var(--s-fg);outline-offset:4px}
.ws-show-track{display:block;height:3px;overflow:hidden;border-radius:3px;background-color:color-mix(in srgb,var(--s-fg) 28%,transparent)}
.ws-show-bar{display:block;height:100%;transform-origin:0 50%;transform:scaleX(0);background-color:var(--ws-accent)}
.ws-show-tab[aria-current=true] .ws-show-bar{transform:scaleX(1)}
.ws-show-thumb{width:4.25rem;aspect-ratio:16/10;flex:none;object-fit:cover;border-radius:calc(var(--ws-radius) * .5)}
.ws-show-tab-text{min-width:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:.86rem;font-weight:600;line-height:1.3}
.ws-show-pause{background-color:color-mix(in srgb,var(--ws-dark) 55%,transparent);border-color:color-mix(in srgb,var(--s-fg) 45%,transparent);color:var(--s-fg)}
.ws-show[data-paused] :is(.ws-show-bar,.ws-show-img),.ws-show[data-offscreen] :is(.ws-show-bar,.ws-show-img){animation-play-state:paused}
@keyframes ws-show-zoom{from{transform:scale(1.12)}to{transform:scale(1)}}
@keyframes ws-show-copy{from{opacity:0;transform:translate3d(0,1.75rem,0)}}
@keyframes ws-show-bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@media screen and (prefers-reduced-motion:no-preference){
.ws-root[data-motion]:not([data-still]) .ws-show-slide{transition:opacity .9s ease,visibility 0s linear .9s}
.ws-root[data-motion]:not([data-still]) .ws-show-slide[data-active]{transition:opacity .9s ease,visibility 0s}
.ws-root[data-motion]:not([data-still]) .ws-show-slide[data-active] .ws-show-img{will-change:transform;animation:ws-show-zoom 12s ease-out both}
.ws-root[data-motion]:not([data-still]) .ws-show-slide[data-active] .ws-show-copy{animation:ws-show-copy .9s cubic-bezier(.2,.75,.25,1) .2s both}
.ws-root[data-motion]:not([data-still]) .ws-show-bar[data-run]{animation:ws-show-bar var(--ws-show-s,7s) linear both}
}
.ws-noscroll{scrollbar-width:none}
.ws-noscroll::-webkit-scrollbar{display:none}

.ws-btn{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;padding:.8rem 1.6rem;font-size:1rem;font-weight:600;line-height:1.25;text-align:center;text-decoration:none;cursor:pointer;border:2px solid transparent;border-radius:var(--ws-button-radius);transition:transform .18s ease,box-shadow .18s ease,background-color .18s ease,color .18s ease,border-color .18s ease}
.ws-btn-sm{padding:.55rem 1.1rem;font-size:.9rem}
.ws-btn-main{background-color:var(--s-btn);color:var(--s-btn-fg);border-color:var(--s-btn);box-shadow:0 1px 2px rgb(0 0 0 / .14)}
.ws-btn-main:hover{transform:translateY(-1px);box-shadow:0 10px 22px -10px rgb(0 0 0 / .5)}
.ws-root[data-btn=outline] .ws-btn-main{background-color:transparent;color:var(--s-btn);box-shadow:none}
.ws-root[data-btn=outline] .ws-btn-main:hover{background-color:var(--s-btn);color:var(--s-btn-fg)}
.ws-root[data-btn=gradient] .ws-btn-main{background-image:linear-gradient(135deg,var(--s-btn),color-mix(in oklab,var(--s-btn) 55%,var(--ws-primary)));border-color:transparent}
.ws-root[data-btn=soft] .ws-btn-main{background-color:color-mix(in srgb,var(--s-btn) 16%,transparent);color:var(--s-fg);border-color:transparent;box-shadow:none}
.ws-root[data-btn=soft] .ws-btn-main:hover{background-color:color-mix(in srgb,var(--s-btn) 26%,transparent)}
.ws-root[data-btn=brutal] .ws-btn-main,.ws-root[data-btn=brutal] .ws-btn-alt{border-color:var(--s-fg);box-shadow:4px 4px 0 var(--s-fg)}
.ws-root[data-btn=brutal] .ws-btn-main:hover,.ws-root[data-btn=brutal] .ws-btn-alt:hover{transform:translate(-2px,-2px);box-shadow:6px 6px 0 var(--s-fg)}
.ws-root[data-btn=glow] .ws-btn-main{box-shadow:0 0 0 1px color-mix(in srgb,var(--s-btn) 55%,transparent),0 10px 30px -8px color-mix(in srgb,var(--s-btn) 75%,transparent)}
.ws-btn-alt{background-color:transparent;color:var(--s-fg);border-color:color-mix(in srgb,var(--s-fg) 35%,transparent)}
.ws-btn-alt:hover{background-color:color-mix(in srgb,var(--s-fg) 10%,transparent);transform:translateY(-1px)}

.ws-field{display:block;width:100%;min-width:0;padding:.72rem .9rem;font:inherit;font-size:1rem;line-height:1.4;color:var(--s-fg);background-color:color-mix(in srgb,var(--s-fg) 4%,var(--s-bg));border:1px solid color-mix(in srgb,var(--s-fg) 26%,transparent);border-radius:var(--ws-radius);transition:border-color .15s ease,box-shadow .15s ease}
.ws-field::placeholder{color:color-mix(in srgb,var(--s-fg) 42%,transparent)}
.ws-field:focus{outline:none;border-color:var(--s-mark);box-shadow:0 0 0 3px color-mix(in srgb,var(--s-mark) 30%,transparent)}
.ws-field:disabled{opacity:.75;cursor:not-allowed}
.ws-field[aria-invalid=true]{border-color:color-mix(in srgb,#dc2626 75%,var(--s-fg));box-shadow:0 0 0 3px color-mix(in srgb,#dc2626 20%,transparent)}
.ws-field[type=date]{min-height:2.95rem}
textarea.ws-field{resize:vertical;min-height:7rem}
.ws-field-select{appearance:none;-webkit-appearance:none;padding-right:2.5rem;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-position:calc(100% - 19px) 52%,calc(100% - 14px) 52%;background-size:5px 5px;background-repeat:no-repeat}
.ws-field-select option{color:#111;background-color:#fff}
.ws-root input[type=checkbox],.ws-root input[type=radio]{accent-color:var(--s-mark)}
.ws-choice{display:inline-flex;align-items:center;gap:.55rem;max-width:100%;padding:.6rem .95rem;font-size:.95rem;border:1px solid color-mix(in srgb,var(--s-fg) 24%,transparent);border-radius:var(--ws-button-radius);cursor:pointer;transition:border-color .15s ease,background-color .15s ease}
.ws-choice:hover{border-color:color-mix(in srgb,var(--s-mark) 60%,transparent)}
.ws-choice:has(input:checked){border-color:var(--s-mark);background-color:color-mix(in srgb,var(--s-mark) 14%,transparent);font-weight:600}
.ws-choice:has(input:focus-visible){outline:2px solid var(--s-mark);outline-offset:2px}
.ws-error{font-size:.875rem;font-weight:600;color:color-mix(in srgb,#dc2626 72%,var(--s-fg))}
.ws-form-done{display:flex;align-items:flex-start;gap:1rem;padding:1.25rem;border:1px solid var(--s-mark);border-radius:var(--ws-radius);background-color:color-mix(in srgb,var(--s-mark) 8%,transparent)}
.ws-progress{height:6px;border-radius:999px;overflow:hidden;background-color:color-mix(in srgb,var(--s-fg) 12%,transparent)}
.ws-progress-bar{height:100%;background-color:var(--s-mark);transform-origin:left center;transition:transform .3s ease}

.ws-navlink{display:inline-flex;align-items:center;gap:.25rem;padding:.5rem .75rem;font-size:.92rem;font-weight:500;line-height:1.3;color:var(--s-fg);border-radius:min(var(--ws-radius),.75rem);transition:background-color .15s ease}
.ws-navlink:hover{background-color:color-mix(in srgb,var(--s-fg) 10%,transparent)}
.ws-navlink[aria-current=page]{font-weight:700;box-shadow:inset 0 -2px 0 var(--s-mark)}
.ws-skip{position:absolute;left:.75rem;top:-4rem;z-index:60;padding:.6rem 1rem;border-radius:.5rem;font-weight:600;background-color:var(--ws-primary);color:var(--ws-on-primary);transition:top .15s ease}
.ws-skip:focus{top:.75rem}
.ws-wa{display:inline-flex;align-items:center;gap:.6rem;padding:.9rem;border-radius:999px;font-weight:600;color:#fff;background-color:#128c7e;box-shadow:0 10px 30px -10px rgb(0 0 0 / .55);transition:transform .15s ease,background-color .15s ease}
.ws-wa:hover{background-color:#0e7468;transform:translateY(-2px)}

@keyframes ws-fade{from{opacity:0}to{opacity:1}}
@keyframes ws-rise{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:none}}
@keyframes ws-zoom{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:none}}
@keyframes ws-slide{from{opacity:0;transform:translateX(-36px)}to{opacity:1;transform:none}}
@keyframes ws-flip{from{opacity:0;transform:perspective(1200px) rotateX(14deg) translateY(36px)}to{opacity:1;transform:none}}
@keyframes ws-pop{0%{opacity:0;transform:scale(.86)}70%{opacity:1;transform:scale(1.015)}100%{opacity:1;transform:none}}
@media screen and (prefers-reduced-motion:no-preference){
@supports (animation-timeline:view()){
.ws-root[data-anim=fade] .ws-section:not([data-reveal]) .ws-reveal,.ws-root[data-motion] .ws-section[data-reveal=fade] .ws-reveal{animation:ws-fade linear both;animation-timeline:view();animation-range:entry 0% entry 40%}
.ws-root[data-anim=rise] .ws-section:not([data-reveal]) .ws-reveal,.ws-root[data-motion] .ws-section[data-reveal=rise] .ws-reveal{animation:ws-rise linear both;animation-timeline:view();animation-range:entry 0% entry 40%}
.ws-root[data-anim=zoom] .ws-section:not([data-reveal]) .ws-reveal,.ws-root[data-motion] .ws-section[data-reveal=zoom] .ws-reveal{animation:ws-zoom linear both;animation-timeline:view();animation-range:entry 0% entry 40%}
.ws-root[data-anim=slide] .ws-section:not([data-reveal]) .ws-reveal,.ws-root[data-motion] .ws-section[data-reveal=slide] .ws-reveal{animation:ws-slide linear both;animation-timeline:view();animation-range:entry 0% entry 40%}
.ws-root[data-anim=flip] .ws-section:not([data-reveal]) .ws-reveal,.ws-root[data-motion] .ws-section[data-reveal=flip] .ws-reveal{animation:ws-flip linear both;animation-timeline:view();animation-range:entry 0% entry 40%}
.ws-root[data-anim=pop] .ws-section:not([data-reveal]) .ws-reveal,.ws-root[data-motion] .ws-section[data-reveal=pop] .ws-reveal{animation:ws-pop linear both;animation-timeline:view();animation-range:entry 0% entry 40%}
.ws-root[data-still] .ws-reveal{animation:none!important}
}
}
@media (prefers-reduced-motion:reduce){
.ws-btn,.ws-card,.ws-logo,.ws-wa,.ws-navlink,.ws-tab,.ws-cbtn,.ws-field,.ws-choice,.ws-progress-bar{transition:none}
.ws-btn:hover,.ws-card-hover:hover,.ws-wa:hover{transform:none}
}

/* ── Movimiento y efectos ─────────────────────────────────────────────────
   Lo que entra al bajar o al abrir la página solo corre con data-motion (el
   sitio publicado, o «Ver con movimiento» en el editor) y nunca con
   data-still (miniaturas, capturas) ni con «reducir movimiento». Lo que se
   repite sin fin (aurora, burbujas, acercamiento lento) se pausa fuera de
   pantalla con data-offscreen. Solo se anima transform/opacity en capas
   grandes; nada de filter ni mezclas. */
.ws-count{font-variant-numeric:tabular-nums}
.ws-bg-clip{position:absolute;inset:0;overflow:clip;pointer-events:none}
.ws-bg-clip .ws-bg-media,.ws-bgv-media{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ws-bgv{position:absolute;inset:0;overflow:clip;pointer-events:none}
.ws-bgv-frame{position:absolute;top:50%;left:50%;border:0;transform:translate(-50%,-50%);pointer-events:none}
.ws-bgv-toggle{position:absolute;right:.9rem;bottom:calc(.9rem + var(--ws-shape-pad,0px));z-index:5;display:inline-flex;align-items:center;justify-content:center;width:2.5rem;height:2.5rem;border-radius:999px;border:1px solid rgb(255 255 255 / .5);background-color:rgb(0 0 0 / .5);color:#fff;cursor:pointer;opacity:.8;transition:opacity .15s ease}
.ws-bgv-toggle:hover,.ws-bgv-toggle:focus-visible{opacity:1}
.ws-kenburns{position:absolute;inset:0;transform-origin:50% 40%;will-change:transform;animation:ws-kenburns 26s ease-in-out infinite alternate}
.ws-kenburns[data-offscreen],.ws-root[data-still] .ws-kenburns{animation-play-state:paused}
@keyframes ws-kenburns{from{transform:scale(1)}to{transform:scale(1.14) translate3d(-1.5%,-1%,0)}}
.ws-parallax{position:absolute;inset:0}
@keyframes ws-parallax{from{transform:translate3d(0,-9%,0)}to{transform:translate3d(0,9%,0)}}

.ws-aurora{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.ws-aurora-blob{position:absolute;width:75%;aspect-ratio:1;border-radius:50%;opacity:.6;will-change:transform;animation:ws-aurora-a 22s ease-in-out infinite alternate}
.ws-aurora-1{left:-18%;top:-38%;background-image:radial-gradient(closest-side,color-mix(in srgb,var(--ws-accent) 62%,transparent),transparent)}
.ws-aurora-2{right:-24%;top:5%;background-image:radial-gradient(closest-side,color-mix(in oklab,var(--ws-accent) 45%,var(--ws-primary)),transparent);animation-name:ws-aurora-b;animation-duration:27s}
.ws-aurora-3{left:18%;bottom:-55%;background-image:radial-gradient(closest-side,color-mix(in oklab,var(--ws-accent) 55%,#fff 25%),transparent);animation-duration:31s;animation-direction:alternate-reverse}
.ws-aurora[data-offscreen] .ws-aurora-blob,.ws-root[data-still] .ws-aurora-blob{animation-play-state:paused}
@keyframes ws-aurora-a{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(20%,14%,0) scale(1.18)}}
@keyframes ws-aurora-b{from{transform:translate3d(0,0,0) scale(1.1)}to{transform:translate3d(-18%,12%,0) scale(.88)}}
.ws-orbs{position:absolute;inset:0;overflow:hidden;pointer-events:none;container-type:size}
.ws-orb{position:absolute;left:var(--x);bottom:-12%;width:var(--s);aspect-ratio:1;border-radius:50%;opacity:0;will-change:transform,opacity;background-image:radial-gradient(circle at 42% 38%,color-mix(in srgb,#fff 45%,var(--ws-accent)) 0,color-mix(in srgb,var(--ws-accent) 70%,transparent) 30%,color-mix(in srgb,var(--ws-accent) 22%,transparent) 55%,transparent 70%);animation:ws-orb var(--t) linear var(--d) infinite}
.ws-orbs[data-offscreen] .ws-orb,.ws-root[data-still] .ws-orb{animation-play-state:paused}
@keyframes ws-orb{0%{opacity:0;transform:translate3d(0,0,0)}12%{opacity:.75}80%{opacity:.5}100%{opacity:0;transform:translate3d(var(--dx),-125cqh,0)}}
.ws-pat-grain{-webkit-mask-image:none;mask-image:none;opacity:.2;background-size:180px 180px;background-image:url(data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20width%3D%27180%27%20height%3D%27180%27%3E%3Cfilter%20id%3D%27n%27%3E%3CfeTurbulence%20type%3D%27fractalNoise%27%20baseFrequency%3D%27.8%27%20numOctaves%3D%273%27%20stitchTiles%3D%27stitch%27%2F%3E%3CfeColorMatrix%20values%3D%270%200%200%200%20.5%20%200%200%200%200%20.5%20%200%200%200%200%20.5%20%200%200%200%20.9%200%27%2F%3E%3C%2Ffilter%3E%3Crect%20width%3D%27100%25%27%20height%3D%27100%25%27%20filter%3D%27url%28%23n%29%27%2F%3E%3C%2Fsvg%3E)}

.ws-word{display:inline-block}
.ws-title-gradient{background-image:linear-gradient(100deg,var(--s-fg) 10%,var(--s-mark) 58%,color-mix(in oklab,var(--s-mark) 55%,var(--s-fg)));-webkit-background-clip:text;background-clip:text;color:transparent}
@supports not ((background-clip:text) or (-webkit-background-clip:text)){.ws-title-gradient{color:inherit;background-image:none}}
.ws-marker{background-image:linear-gradient(color-mix(in srgb,var(--s-mark) 45%,transparent),color-mix(in srgb,var(--s-mark) 45%,transparent));background-repeat:no-repeat;background-size:100% .32em;background-position:0 90%;-webkit-box-decoration-break:clone;box-decoration-break:clone}

.ws-root[data-hover=glow] :is(.ws-card-hover,.grid .ws-card):not(:has(form)):hover{border-color:var(--s-mark);box-shadow:0 0 0 1px var(--s-mark),0 14px 40px -14px color-mix(in srgb,var(--s-mark) 75%,transparent)}
.ws-root[data-hover=spotlight] :is(.ws-card-hover,.grid .ws-card):not(:has(form))[data-pointer]{background-image:radial-gradient(circle 15rem at var(--ws-mx,50%) var(--ws-my,50%),color-mix(in srgb,var(--s-mark) 20%,transparent),transparent 72%)}
.ws-root[data-hover=tilt] :is(.ws-card-hover,.grid .ws-card):not(:has(form)){transition:transform .45s cubic-bezier(.2,.8,.2,1),box-shadow .2s ease,border-color .2s ease}
.ws-root[data-hover=tilt] :is(.ws-card-hover,.grid .ws-card):not(:has(form))[data-pointer]{transform:perspective(900px) rotateX(var(--ws-rx,0deg)) rotateY(var(--ws-ry,0deg)) scale(1.02);transition:transform .12s ease-out,box-shadow .2s ease;box-shadow:0 24px 50px -28px rgb(0 0 0 / .55)}

.ws-scroll-progress{position:fixed;left:0;right:0;top:0;z-index:70;height:3px;transform-origin:0 50%;transform:scaleX(0);pointer-events:none;display:none;background-image:linear-gradient(90deg,var(--ws-accent),color-mix(in oklab,var(--ws-accent) 45%,var(--ws-primary)))}
@keyframes ws-scroll-progress{to{transform:scaleX(1)}}
@supports (animation-timeline:scroll()){
.ws-root[data-motion] .ws-scroll-progress{display:block;animation:ws-scroll-progress linear both;animation-timeline:scroll(root)}
}

@keyframes ws-word{from{opacity:0;transform:translate3d(0,.55em,0) rotate(2deg)}}
@keyframes ws-marker{from{background-size:0% .32em}}
@keyframes ws-item{from{opacity:0;translate:0 26px}}
@media screen and (prefers-reduced-motion:no-preference){
.ws-root[data-motion]:not([data-still]) .ws-word{animation:ws-word .8s cubic-bezier(.2,.75,.25,1) both;animation-delay:calc(var(--w,0) * 70ms + 120ms)}
.ws-root[data-motion]:not([data-still]) .ws-marker{animation:ws-marker 1s cubic-bezier(.65,0,.35,1) .6s both}
@supports (animation-timeline:view()){
.ws-root[data-motion][data-cascade]:not([data-still]) .ws-section:not([data-reveal=none]) .ws-reveal .grid :not(.grid * *):not(form *){animation:ws-item linear both;animation-timeline:view();animation-range:entry 0% entry 55%}
.ws-root[data-motion][data-cascade]:not([data-still]) .ws-section:not([data-reveal=none]) .ws-reveal .grid :nth-child(3n+2):not(.grid * *):not(form *){animation-range:entry 10% entry 65%}
.ws-root[data-motion][data-cascade]:not([data-still]) .ws-section:not([data-reveal=none]) .ws-reveal .grid :nth-child(3n+3):not(.grid * *):not(form *){animation-range:entry 20% entry 75%}
.ws-root[data-motion]:not([data-still]) .ws-parallax{inset:-14% 0;animation:ws-parallax linear both;animation-timeline:view();animation-range:cover 0% cover 100%}
}
}
@media (prefers-reduced-motion:reduce){
.ws-kenburns,.ws-aurora-blob{animation:none}
.ws-orb{animation:none;opacity:.45;bottom:calc(var(--y) * 1%)}
.ws-root[data-hover=tilt] :is(.ws-card-hover,.grid .ws-card)[data-pointer]{transform:none}
}
@media print{.ws-bgv,.ws-bgv-toggle,.ws-scroll-progress,.ws-aurora,.ws-orbs{display:none}}

.ws-canvas{position:relative;container-type:inline-size;height:var(--canvas-height);isolation:isolate}
.ws-canvas-element{position:absolute;left:var(--desktop-x);top:var(--desktop-y);width:var(--desktop-width);height:var(--desktop-height);font-size:clamp(10px,var(--canvas-font),160px);line-height:1.2;overflow:hidden}
.ws-canvas-element[data-kind=text]{overflow:visible}
.ws-canvas-motion,.ws-canvas-link{display:flex;align-items:center;width:100%;height:100%;border-radius:inherit}
.ws-canvas-link:focus-visible{outline:3px solid currentColor;outline-offset:-3px}
@container (max-width:900px){.ws-canvas-element{left:var(--tablet-x);top:var(--tablet-y);width:var(--tablet-width);height:var(--tablet-height);font-size:clamp(10px,var(--tablet-font),160px)}}
@container (max-width:600px){.ws-canvas{height:var(--canvas-mobile-height)}.ws-canvas-element{left:var(--mobile-x);top:var(--mobile-y);width:var(--mobile-width);height:var(--mobile-height);font-size:clamp(10px,var(--mobile-font),160px)}.ws-canvas-element[data-mobile-hidden]{display:none}}
@keyframes ws-canvas-float{0%,100%{translate:0 0}50%{translate:0 -10px}}
@media (prefers-reduced-motion:no-preference){
.ws-canvas-motion[data-motion=fade]{animation:ws-fade var(--canvas-duration) ease var(--canvas-delay) both}
.ws-canvas-motion[data-motion=rise]{animation:ws-rise var(--canvas-duration) ease var(--canvas-delay) both}
.ws-canvas-motion[data-motion=zoom]{animation:ws-zoom var(--canvas-duration) ease var(--canvas-delay) both}
.ws-canvas-motion[data-motion=float]{animation:ws-canvas-float var(--canvas-duration) ease-in-out var(--canvas-delay) infinite}
.ws-canvas-element:hover .ws-canvas-motion[data-motion=float]{animation-play-state:paused}
}
@media (prefers-reduced-motion:no-preference){@supports(animation-timeline:view()){.ws-canvas-motion[data-motion=fade],.ws-canvas-motion[data-motion=rise],.ws-canvas-motion[data-motion=zoom]{animation-timeline:view();animation-range:entry 0% entry 70%;animation-delay:0s}}}
@media print{.ws-canvas-motion{animation:none!important}}
`;

/** Hoja completa del renderizador: la base y, después, los efectos (`site-css-fx.ts`). */
export const SITE_CSS = SITE_BASE_CSS + SITE_FX_CSS;

/** Entrada y salida de cada estilo de transición entre páginas (`theme.pageTransitionStyle`). */
const PAGE_TRANSITIONS: Record<SitePageTransition, string> = {
  fade: '::view-transition-old(root),::view-transition-new(root){animation-duration:.38s;animation-timing-function:cubic-bezier(.4,0,.2,1)}',
  slide: `::view-transition-old(root){animation:ws-vt-left .5s cubic-bezier(.65,0,.35,1) both}
::view-transition-new(root){animation:ws-vt-from-right .5s cubic-bezier(.65,0,.35,1) both}
@keyframes ws-vt-left{to{opacity:.4;transform:translate3d(-28%,0,0)}}
@keyframes ws-vt-from-right{from{transform:translate3d(100%,0,0)}}`,
  rise: `::view-transition-old(root){animation:ws-vt-sink .6s cubic-bezier(.65,0,.35,1) both}
::view-transition-new(root){animation:ws-vt-rise .6s cubic-bezier(.65,0,.35,1) both}
@keyframes ws-vt-sink{to{opacity:.4;transform:scale(.94)}}
@keyframes ws-vt-rise{from{transform:translate3d(0,100%,0)}}`,
  zoom: `::view-transition-old(root){animation:ws-vt-away .45s ease-in both}
::view-transition-new(root){animation:ws-vt-near .55s cubic-bezier(.2,.75,.25,1) .1s both}
@keyframes ws-vt-away{to{opacity:0;transform:scale(1.12)}}
@keyframes ws-vt-near{from{opacity:0;transform:scale(.9)}}`,
  curtain: `::view-transition-old(root){animation:none}
::view-transition-new(root){animation:ws-vt-curtain .75s cubic-bezier(.76,0,.24,1) both}
@keyframes ws-vt-curtain{from{clip-path:inset(0 50%)}to{clip-path:inset(0 0)}}`,
  iris: `::view-transition-old(root){animation:none}
::view-transition-new(root){animation:ws-vt-iris .8s cubic-bezier(.65,0,.35,1) both}
@keyframes ws-vt-iris{from{clip-path:circle(0 at 50% 50%)}to{clip-path:circle(75vmax at 50% 50%)}}`,
};

/**
 * Transición entre páginas del mismo sitio (View Transitions entre
 * documentos). Va aparte porque declara una regla del documento entero: solo
 * la pone el sitio publicado con `theme.pageTransitions`, nunca el editor ni
 * un sitio incrustado. Con «reducir movimiento», sin transición. El estilo
 * elige un texto de una lista cerrada: nada del usuario entra al CSS.
 */
export function pageTransitionCss(style: SitePageTransition): string {
  return `
@view-transition{navigation:auto}
${PAGE_TRANSITIONS[style]}
@media (prefers-reduced-motion:reduce){@view-transition{navigation:none}}
`;
}

/** El fundido de siempre. */
export const PAGE_TRANSITION_CSS = pageTransitionCss('fade');
