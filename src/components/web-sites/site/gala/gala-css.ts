/**
 * Estilos de la familia «Gala» (portadas Gala, Arcos y Afiche; Actos,
 * Pasarela, Titulares, De cine, Recorrido, Escalera, Bandas cruzadas y Gran final). Se
 * suma a `SITE_CSS` y sigue sus reglas: contenido constante, sin comillas, `&`
 * ni `>`, y en capas grandes solo se anima `transform`/`opacity`.
 *
 * Cada diseño tiene primero su versión QUIETA y completa (es lo que se ve con
 * «reducir movimiento», sin JavaScript, al imprimir y en el editor) y después,
 * dentro de `prefers-reduced-motion:no-preference` y con `data-motion`, la que
 * se mueve. Las escenas fijas usan `position:sticky` + un tramo vacío
 * (`ws-pin-run`) y líneas de tiempo de scroll: nada corre en JavaScript.
 */
export const GALA_CSS = `
/* ── Familia «Gala» ── */
/* Ningún párrafo termina con una palabra sola; lo que ya se balancea (los títulos) sigue igual. */
:where(.ws-root) p{text-wrap:pretty}
/* La etiqueta «Hecho con Aether ERP» la pone la plataforma, fija sobre el botón de WhatsApp. Aquí va en oscuro y, en una pantalla chica, donde tapaba los botones de la portada, cierra la página bajo el pie (que le presta su color). */
.ws-root ~ .aether-platform-badge{border-color:rgb(255 255 255 / .18);background-color:rgb(15 12 9 / .82);color:rgb(255 255 255 / .86);opacity:1}
@media (max-width:899px){
.ws-root:has(~ .aether-platform-badge) footer{box-shadow:0 10rem var(--s-bg)}
.ws-root ~ .aether-platform-badge{position:relative;right:auto;bottom:auto;width:fit-content;min-height:2.75rem;margin:0 auto 1.25rem}
}
.ws-t-giant{padding-bottom:.06em;font-size:clamp(1.5rem,min(calc(var(--ws-word,11) * var(--ws-fit,1) * 1cqi),var(--ws-giant,15cqi)),8.5rem);line-height:1}
.ws-t-scene{font-size:clamp(1.15rem,min(calc(var(--ws-word,11) * var(--ws-fit,1) * 1cqi),var(--ws-scene,10.5cqi)),5.25rem);line-height:1.02}
.ws-scene-head{position:relative;width:100%;max-width:var(--ws-max);margin-inline:auto;padding:clamp(4.5rem,9cqi,7.5rem) 1.25rem clamp(2rem,4cqi,3.5rem)}
.ws-pin-run{display:none}
.ws-beam{position:absolute;top:-14%;left:var(--x);width:64%;height:124%;margin-left:-32%;pointer-events:none;transform-origin:50% 0;transform:rotate(var(--a));background-image:conic-gradient(from 168deg at 50% 0,transparent,color-mix(in srgb,var(--s-mark) 30%,transparent) 12deg,transparent 24deg)}
.ws-portal{position:absolute;pointer-events:none;border:2px solid color-mix(in srgb,var(--s-mark) 78%,#fff);box-shadow:0 0 1.5rem color-mix(in srgb,var(--s-mark) 58%,transparent),inset 0 0 1.5rem color-mix(in srgb,var(--s-mark) 42%,transparent)}
@container (min-width:42rem){.ws-scene-head{padding-inline:2rem}}
.ws-under-header:is([data-ws-variant=gala],[data-ws-variant=arches],[data-ws-variant=poster]){padding-top:0}

/* Portada «Gala»: escenario dibujado; el lienzo 3D lo reemplaza cuando está listo. */
.ws-gala{--ws-giant:min(15cqi,13svh);position:relative;isolation:isolate;overflow:clip;display:flex;flex-direction:column;min-height:max(34rem,min(100svh,66rem));background-color:var(--ws-dark)}
.ws-gala-set,.ws-gala-canvas{position:absolute;inset:0;pointer-events:none}
.ws-gala-canvas{width:100%;height:100%;opacity:0;transition:opacity .7s ease}
.ws-gala[data-scene=on] .ws-gala-canvas{opacity:1}
.ws-gala[data-scene=on] :is(.ws-gala-set,.ws-gala-drape,.ws-gala-crown){visibility:hidden;transition:visibility 0s .7s}
.ws-gala-crown{position:relative;flex:1 1 0;min-height:clamp(11rem,min(44cqi,38svh),25rem);width:min(100%,52rem);margin:5.5rem auto 0}
.ws-gala-crown .ws-tiara{position:absolute;left:9%;top:4%;width:82%;height:86%}
.ws-gala-portal{inset:calc((1 - var(--k)) * 50%) calc((1 - var(--k) * .62) * 50%);opacity:var(--o)}
.ws-gala-floor{position:absolute;inset:auto 0 0;height:62%;pointer-events:none;background-image:linear-gradient(to top,var(--ws-dark) 52%,color-mix(in srgb,var(--ws-dark) 70%,transparent) 74%,transparent)}
.ws-gala-drape{position:absolute;top:0;bottom:0;width:50.5%;pointer-events:none;background-color:var(--ws-velvet);background-image:linear-gradient(to top,color-mix(in srgb,var(--ws-dark) 92%,transparent) 6%,transparent 74%),repeating-linear-gradient(var(--ws-folds,90deg),rgb(0 0 0 / .8) 0,rgb(0 0 0 / .5) 2%,rgb(0 0 0 / .22) 3.9%,rgb(0 0 0 / .5) 5.8%,rgb(0 0 0 / .8) 7.8%,rgb(0 0 0 / .95) 11.7%,rgb(0 0 0 / .8) 15.6%)}
.ws-gala-drape-l{--ws-folds:270deg;left:0;transform-origin:0 50%;transform:scaleX(.2)}
.ws-gala-drape-r{right:0;transform-origin:100% 50%;transform:scaleX(.2)}
.ws-gala-copy{position:relative;z-index:1;width:100%;max-width:var(--ws-max);margin-inline:auto;padding:0 1.25rem max(4.75rem,8svh)}
.ws-gala-copy .ws-eyebrow{display:inline-block;padding:.5em 1.15em;border:1px solid color-mix(in srgb,var(--s-mark) 55%,transparent);background-color:color-mix(in srgb,var(--ws-dark) 86%,transparent)}
.ws-gala-pause{position:absolute;left:1rem;bottom:1rem;z-index:2;background-color:color-mix(in srgb,var(--ws-dark) 55%,transparent)}
.ws-tiara{overflow:visible}
@container (min-width:42rem){
.ws-gala-copy{padding-inline:2rem}
.ws-gala-portal{inset:calc((1 - var(--k)) * 50%)}
}
.ws-gala-crown .ws-gala-portal:nth-child(n+3){bottom:-400%}
@media (max-height:32rem){
.ws-gala{--ws-giant:min(15cqi,17svh)}
.ws-gala-crown{min-height:8.5rem;margin-top:4rem}
}
@keyframes ws-gala-open{from{transform:scaleX(1)}}

/* Portada «Arcos» */
.ws-arches{--ws-giant:min(15cqi,14svh);position:relative;display:flex;flex-direction:column;gap:clamp(2.5rem,6cqi,4rem);width:100%;max-width:min(100%,calc(var(--ws-max) + 14rem));margin-inline:auto;padding:7.5rem 1.25rem clamp(3.5rem,8cqi,6rem)}
.ws-arches-glow{position:absolute;inset:0 -50cqi;pointer-events:none;background-image:radial-gradient(38% 46% at 50% 62%,color-mix(in srgb,var(--s-mark) 20%,transparent),transparent)}
.ws-arches-copy{position:relative}
.ws-arches-row{position:relative;display:flex;flex-wrap:wrap;justify-content:center;gap:2rem .9rem}
.ws-arches-item{flex:0 1 calc(50% - .6rem);min-width:0;max-width:22rem}
.ws-arches[data-n=n1] .ws-arches-item{flex-basis:20rem}
.ws-arches-name{display:block;font-size:clamp(.8rem,min(calc(var(--ws-word,11) * var(--ws-fit,1) * 1cqi),max(1rem,calc(11cqi * var(--ws-fit,1)))),1.75rem)}
.ws-archway{position:relative;display:block;aspect-ratio:3/4}
.ws-archway-photo{position:absolute;inset:.5rem;overflow:hidden;border-radius:999px 999px 0 0;background-color:var(--s-card)}
.ws-archway-shade{position:absolute;inset:0;background-image:linear-gradient(to top,color-mix(in srgb,var(--ws-dark) 62%,transparent),transparent 36%)}
.ws-archway-neon{position:absolute;inset:0;pointer-events:none;border:2px solid color-mix(in srgb,var(--s-mark) 82%,#fff);border-radius:999px 999px 0 0;box-shadow:0 0 1.6rem color-mix(in srgb,var(--s-mark) 55%,transparent),inset 0 0 1.2rem color-mix(in srgb,var(--s-mark) 38%,transparent)}
@container (min-width:48rem){
.ws-arches{padding-inline:2rem}
.ws-arches-row{flex-wrap:nowrap;align-items:flex-end;gap:2.25rem}
.ws-arches-item{flex:1 1 0}
}
@container (min-width:64rem){
.ws-arches[data-n=n3] .ws-arches-item:nth-child(2){flex-grow:1.22;max-width:27rem}
.ws-arches[data-n=n2]{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.75fr) minmax(0,1fr);align-items:center;gap:3rem;min-height:min(100svh,60rem)}
.ws-arches[data-n=n2] .ws-arches-row{display:contents}
.ws-arches[data-n=n2] .ws-arches-item{position:relative;width:100%;justify-self:center}
.ws-arches[data-n=n2] .ws-arches-item:first-child{order:-1}
}
@keyframes ws-neon-on{0%,20%,30%{opacity:0}10%,24%{opacity:.8}26%{opacity:.25}100%{opacity:1}}

/* Afiche: la foto se funde con el color de la franja */
.ws-poster{--ws-giant:min(15cqi,14svh);--ws-scene:min(15.5cqi,13svh);position:relative;isolation:isolate;overflow:clip;display:flex;flex-direction:column;text-align:left}
.ws-poster-media{position:relative;height:min(118cqi,66svh);min-height:17rem}
.ws-poster-clip{position:absolute;inset:0;overflow:clip}
.ws-poster-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 18%}
.ws-poster-shade{position:absolute;inset:-2px;background-image:linear-gradient(to top,var(--s-bg) 1%,color-mix(in srgb,var(--s-bg) 72%,transparent) max(18%,6rem),transparent max(52%,13rem))}
.ws-poster-copy{position:relative;z-index:2;width:100%;max-width:var(--ws-max);margin-inline:auto;padding:clamp(4.5rem,10cqi,7rem) 1.25rem clamp(3.5rem,8cqi,6rem)}
.ws-poster[data-photo] .ws-poster-copy{margin-top:-6.5rem;padding-top:0}
.ws-poster-hero:not([data-photo]) .ws-poster-copy{padding-top:9rem}
@container (min-width:48rem){
.ws-poster{justify-content:center;min-height:min(100svh,48rem)}
.ws-poster-hero{min-height:max(30rem,min(100svh,64rem))}
.ws-poster-media{position:absolute;inset:0 0 0 auto;width:57%;height:auto;min-height:0}
.ws-poster[data-side=left] .ws-poster-media{inset:0 auto 0 0}
.ws-poster-shade{background-image:linear-gradient(var(--ws-side,to right),var(--s-bg) 1%,color-mix(in srgb,var(--s-bg) 74%,transparent) 20%,transparent 58%)}
.ws-poster[data-side=left]{--ws-side:to left}
.ws-poster-hero .ws-poster-shade{background-image:linear-gradient(var(--ws-side,to right),var(--s-bg) 1%,color-mix(in srgb,var(--s-bg) 74%,transparent) 20%,transparent 58%),linear-gradient(to top,var(--s-bg) 0,transparent 24%),linear-gradient(to bottom,color-mix(in srgb,var(--s-bg) 82%,transparent),transparent 9rem)}
.ws-act-panel .ws-poster-shade{background-image:linear-gradient(var(--ws-side,to right),var(--s-bg) 1%,color-mix(in srgb,var(--s-bg) 74%,transparent) 20%,transparent 58%),linear-gradient(to top,var(--s-bg) 0,transparent 24%)}
.ws-poster-copy,.ws-poster[data-photo] .ws-poster-copy{margin-top:0;padding:clamp(3.5rem,14svh,7rem) 2rem clamp(3rem,10svh,5rem)}
.ws-poster-hero .ws-poster-copy,.ws-poster-hero[data-photo] .ws-poster-copy{padding-top:6.5rem}
.ws-poster[data-photo] .ws-poster-in{max-width:49%}
.ws-poster[data-photo]:is(.ws-poster-hero,.ws-act-panel) .ws-poster-in{max-width:56%}
.ws-poster[data-photo][data-side=left] .ws-poster-in{margin-left:auto}
}
@keyframes ws-poster-drift{from{transform:scale(1.12) translate3d(0,-2.5%,0)}to{transform:scale(1.02) translate3d(0,1%,0)}}

/* Actos: afiches a pantalla completa, uno encima del otro */
.ws-act-panel .ws-poster-media{flex:1 0 auto;height:min(118cqi,66svh,max(15rem,100svh - 22rem));min-height:0}
.ws-act-panel{min-height:min(100svh,52rem);justify-content:flex-end;background-color:var(--s-bg);border-top:1px solid color-mix(in srgb,var(--s-mark) 42%,transparent);box-shadow:0 -1.5rem 3.5rem rgb(0 0 0 / .4)}
.ws-act-dim{position:absolute;inset:0;z-index:3;pointer-events:none;background-color:#000;opacity:0}
@container (min-width:48rem){
.ws-act-panel{justify-content:center}
.ws-act-panel .ws-poster-media{height:auto}
}
/* En pantalla ancha y con la foto a la izquierda, el centro de una foto apaisada se corre hacia afuera: no queda bajo el título. */
@container (min-width:62rem){.ws-act-panel[data-side=left] .ws-poster-img{object-position:70% 18%}}
@keyframes ws-act-under{to{transform:scale(.93)}}
@keyframes ws-act-dim{to{opacity:.62}}

/* Pasarela: retratos que avanzan desde el fondo */
.ws-runway{position:relative}
.ws-runway-stage{--ws-giant:min(17cqi,15svh);position:relative;isolation:isolate;overflow:clip}
.ws-runway-set{position:absolute;inset:0;z-index:-1;pointer-events:none}
.ws-runway-tunnel{position:absolute;inset:0}
.ws-runway-floor{position:absolute;inset:50% 0 0;background-image:radial-gradient(46% 80% at 50% 100%,color-mix(in srgb,var(--s-mark) 26%,transparent),transparent)}
.ws-runway-rail{display:none;position:absolute;left:50%;top:46%;width:3px;height:92cqi;margin-left:-1.5px;transform-origin:50% 0;transform:rotate(var(--a));background-image:linear-gradient(to bottom,transparent 44%,color-mix(in srgb,var(--s-mark) 82%,#fff) 80%)}
@container (min-width:42rem){.ws-runway-rail{display:block}}
.ws-runway-portal{display:none;inset:clamp(.6rem,2cqi,1.75rem);opacity:.45}
.ws-runway-portal:last-child{display:block}
.ws-runway-cast{position:relative;display:flex;flex-wrap:wrap;justify-content:center;gap:3.5rem 2.5rem;width:100%;max-width:var(--ws-max);margin-inline:auto;padding:clamp(3.5rem,7cqi,5.5rem) 1.25rem clamp(4.5rem,9cqi,7rem)}
.ws-runway-item{display:flex;flex-direction:column;align-items:center;gap:1.5rem;flex:0 1 19rem;min-width:0;text-align:center}
.ws-runway-item .ws-archway{width:min(100%,19rem);flex:none}
.ws-runway-name{width:100%;min-width:0}
@keyframes ws-runway-walk{0%{opacity:0;transform:translate3d(0,0,-2800px)}16%{opacity:.55}40%{opacity:1;transform:translate3d(0,0,0)}75%{opacity:1;transform:translate3d(0,0,24px)}88%{opacity:.5}100%{opacity:0;transform:translate3d(calc(var(--out,1) * 44%),0,620px)}}
@keyframes ws-runway-stay{0%{opacity:0;transform:translate3d(0,0,-2800px)}24%{opacity:.55}60%,100%{opacity:1;transform:translate3d(0,0,0)}}
@keyframes ws-runway-gate{0%{opacity:0;transform:translate3d(0,0,-5200px)}24%{opacity:.5}78%{opacity:.42}94%,100%{opacity:0}100%{transform:translate3d(0,0,520px)}}

/* Titulares */
.ws-headlines{text-align:left;border-top:1px solid var(--s-line)}
.ws-headline{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:.5rem 1.5rem;padding-block:1.6rem;border-bottom:1px solid var(--s-line);color:var(--s-fg)}
.ws-headline-meta{grid-column:1/-1;font-size:.92rem;line-height:1.45;color:var(--s-muted)}
.ws-headline-title{min-width:0;transition:transform .35s cubic-bezier(.2,.75,.25,1)}
.ws-headline-title h3{font-size:clamp(1.25rem,calc(6.2cqi * var(--ws-fit,1)),2.4rem);line-height:1.16}
.ws-headline-arrow{box-sizing:border-box;width:3rem;height:3rem;padding:.8rem;border:1px solid var(--s-line);border-radius:999px;color:var(--s-mark);transition:transform .35s cubic-bezier(.2,.75,.25,1),background-color .2s ease,color .2s ease}
a.ws-headline:hover .ws-headline-arrow,a.ws-headline:focus-visible .ws-headline-arrow{transform:rotate(45deg);background-color:var(--s-btn);border-color:var(--s-btn);color:var(--s-btn-fg)}
@container (min-width:56rem){
.ws-headline{grid-template-columns:minmax(0,15rem) minmax(0,1fr) auto;gap:2.5rem;padding-block:2rem}
.ws-headline-meta{grid-column:auto}
.ws-headline-title:first-child{grid-column:1/3}
a.ws-headline:hover .ws-headline-title{transform:translate3d(.9rem,0,0)}
}

/* Frase de cine */
.ws-cine-quote{line-height:1.08}
.ws-cine-word{display:inline-block;max-width:100%}
@keyframes ws-cine-word{from{opacity:.16}}

/* Manifiesto */
.ws-ink{font-size:clamp(1.6rem,min(calc(var(--ws-word,4) * var(--ws-fit,1) * 1cqi),4.6cqi),3.9rem);line-height:1.24;text-transform:none;text-wrap:pretty}
.ws-ink p + p{margin-top:.8em}
.ws-ink strong{font-weight:inherit;color:var(--s-mark)}

/* Recorrido: la línea de tiempo pasa de lado */
.ws-reel{position:relative}
.ws-reel-stage{position:relative;overflow:clip;text-align:left}
.ws-reel-track{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr));gap:3.5rem 0;width:100%;max-width:var(--ws-max);margin-inline:auto;padding:0 1.25rem clamp(4.5rem,9cqi,7rem)}
.ws-reel-track:first-child{padding-top:clamp(4.5rem,9cqi,7rem)}
.ws-reel-item{display:grid;grid-row:span 3;grid-template-rows:subgrid;row-gap:0;min-width:0;padding-right:2rem}
.ws-reel-when{grid-row:1;align-self:end;min-width:0}
.ws-reel-body{grid-row:3;min-width:0}
.ws-reel-frame{margin-bottom:1.25rem}
.ws-reel-photo{display:block;width:100%;aspect-ratio:3/2;object-fit:cover;object-position:50% 16%}
.ws-reel-date{line-height:1.02;color:var(--s-mark);font-size:clamp(1.5rem,min(calc(var(--ws-word,11) * var(--ws-fit,1) * 1cqi),17cqi),5.5rem)}
.ws-reel-dot{grid-row:2;display:block;height:.8rem;margin:1.4rem -2rem 1.4rem 0;background-image:radial-gradient(circle at .4rem 50%,var(--s-mark) .3rem,transparent .34rem),linear-gradient(var(--s-line),var(--s-line));background-size:100% 100%,100% 1px;background-position:0 0,0 50%;background-repeat:no-repeat}
@container (min-width:42rem){.ws-reel-track{padding-inline:2rem}}
@keyframes ws-reel{to{transform:translate3d(min(0px,calc(100cqi - 100%)),0,0)}}

/* Escalera: peldaños encendidos que suben hacia el último paso */
.ws-stairs{--ws-rise:clamp(1.75rem,4.5cqi,3.75rem);text-align:left}
.ws-stair{display:grid;grid-template-columns:clamp(3rem,18cqi,5.5rem) minmax(0,1fr);gap:0 1rem;margin-left:calc(var(--i) * 3.5%);padding:1.6rem .85rem 2.5rem 1rem;border-top:2px solid var(--s-mark);box-shadow:0 -.9rem 1.5rem -1.3rem var(--s-mark);background-image:linear-gradient(to bottom,var(--s-mark),transparent),linear-gradient(to bottom,color-mix(in srgb,var(--s-mark) 17%,transparent),transparent);background-size:2px 72%,100% 84%;background-repeat:no-repeat}
.ws-stair-num{color:var(--s-mark);font-size:clamp(3rem,17cqi,5rem);line-height:.86}
.ws-stair-title{font-size:clamp(1.15rem,calc(11cqi * var(--ws-fit,1)),1.75rem);line-height:1.14}
@container (min-width:48rem){
.ws-stairs{grid-template-columns:repeat(var(--n),minmax(0,1fr));row-gap:4rem}
.ws-stair{display:block;margin:calc((var(--n) - 1 - var(--i)) * var(--ws-rise)) 0 0;padding:1.9rem 1.6rem 3rem}
.ws-stair-num{display:block;margin-bottom:1.4rem;font-size:clamp(4.5rem,10cqi,8.5rem)}
}

/* Bandas cruzadas de satín */
.ws-sash{position:relative;isolation:isolate;overflow:clip;padding-block:clamp(3.4rem,8cqi,6.75rem)}
.ws-sash-band{width:calc(100% + 8rem);margin-inline:-4rem;box-shadow:0 1.2rem 2.2rem -1rem rgb(0 0 0 / .7);border-block:1px solid rgb(255 255 255 / .35)}
.ws-sash-band .ws-marquee{padding-block:.85rem}
.ws-sash-band .ws-marquee-fade{display:none}
.ws-sash-gold{position:relative;transform:rotate(-2.6deg);color:var(--s-btn-fg);background-color:var(--s-btn);background-image:linear-gradient(180deg,rgb(255 255 255 / .42),transparent 32%,rgb(0 0 0 / .1) 60%,rgb(255 255 255 / .26) 84%,rgb(0 0 0 / .08))}
.ws-sash-back{position:absolute;inset:0 0 auto;top:50%;z-index:-1;transform:translate3d(0,-50%,0) rotate(2.4deg)}
.ws-sash-pale{color:var(--s-bg);background-color:color-mix(in srgb,var(--s-fg) 88%,var(--s-bg));background-image:linear-gradient(180deg,rgb(255 255 255 / .5),transparent 36%,rgb(0 0 0 / .12) 66%,rgb(255 255 255 / .3))}
.ws-sash-back .ws-marquee-track{animation-direction:reverse}

/* Gran final */
.ws-finale{--ws-giant:min(15cqi,15svh);position:relative;isolation:isolate;overflow:clip;display:grid;align-items:center;min-height:min(100svh,58rem)}
.ws-finale-lights{position:absolute;inset:0;z-index:-2;pointer-events:none;background-image:radial-gradient(60% 55% at 50% 104%,color-mix(in srgb,var(--s-mark) 30%,transparent),transparent)}
.ws-finale-veil{position:absolute;inset:0;background-image:radial-gradient(max(52cqi,26rem) 46% at 50% 64%,color-mix(in srgb,var(--s-bg) 78%,transparent) 30%,transparent)}
.ws-finale-in{width:100%;min-width:0;max-width:var(--ws-max);margin-inline:auto;padding:clamp(4rem,9cqi,7rem) 1.25rem}
.ws-finale[data-filmed]{align-items:end;min-height:min(100svh,64rem)}
.ws-finale[data-filmed] .ws-finale-in{padding-top:clamp(16rem,46svh,30rem)}
.ws-finale[data-filmed] .ws-finale-veil{background-image:linear-gradient(to top,var(--s-bg) 6%,color-mix(in srgb,var(--s-bg) 72%,transparent) 38%,transparent 72%)}
.ws-finale[data-filmed] .ws-h{text-shadow:0 0 1.75rem var(--s-bg),0 0 .6rem color-mix(in srgb,var(--s-bg) 72%,transparent)}
.ws-finale-crown{display:block;width:min(62cqi,38svh,21rem);height:auto;margin-bottom:clamp(1.25rem,3cqi,2.25rem)}
.ws-confetti{position:absolute;inset:0;z-index:-1;overflow:clip;pointer-events:none;container-type:size}
.ws-confetti-bit{position:absolute;left:var(--x);top:calc(var(--y) * 1%);width:var(--s);height:calc(var(--s) * .46);opacity:.42;transform:rotate(var(--r));background-image:linear-gradient(100deg,var(--s-mark),color-mix(in srgb,var(--s-mark) 40%,#fff) 45%,color-mix(in srgb,var(--s-mark) 80%,#000))}
.ws-confetti-pale{background-image:linear-gradient(100deg,#fff,color-mix(in srgb,var(--s-mark) 30%,#fff))}
.ws-confetti-mid,.ws-confetti-side{display:none}
@container (min-width:56rem){.ws-confetti-side{display:block}}
@container (min-width:42rem){.ws-finale-in{padding-inline:2rem}}
@keyframes ws-finale-sweep{from{transform:rotate(var(--a))}to{transform:rotate(var(--b))}}
@keyframes ws-confetti-fall{0%{opacity:0;transform:translate3d(0,-6cqh,0) rotate3d(.6,.3,.7,0deg)}8%{opacity:1}82%{opacity:.95}100%{opacity:0;transform:translate3d(var(--dx),104cqh,0) rotate3d(.6,.3,.7,var(--r))}}
@keyframes ws-tiara-line{0%{opacity:0;stroke-dashoffset:1}4%{opacity:1}100%{opacity:1;stroke-dashoffset:0}}

@media (prefers-reduced-motion:reduce){
.ws-sash{padding-block:0}
.ws-sash-band{width:auto;margin-inline:0;transform:none}
.ws-sash-band .ws-marquee{padding-inline:1.25rem}
.ws-sash-back{display:none}
.ws-headline-title,.ws-headline-arrow{transition:none}
}
@media screen and (prefers-reduced-motion:no-preference){
.ws-root[data-motion]:not([data-still]) .ws-gala-drape{animation:ws-gala-open 1.7s cubic-bezier(.6,0,.2,1) 1.4s both}
.ws-root[data-motion]:not([data-still]) .ws-arches .ws-archway-neon{animation:ws-neon-on 1.3s linear calc(var(--i,0) * .28s + .3s) both}
.ws-root[data-motion]:not([data-still]) .ws-confetti-bit{display:block;top:0;opacity:0;will-change:transform,opacity;animation:ws-confetti-fall var(--t) cubic-bezier(.3,.25,.65,1) var(--d) both}
.ws-root[data-motion]:not([data-still]) .ws-finale-beam{will-change:transform;animation:ws-finale-sweep var(--t) ease-in-out infinite alternate}
.ws-root[data-motion] :is(.ws-confetti,.ws-finale-lights)[data-offscreen] :is(.ws-confetti-bit,.ws-finale-beam){animation-play-state:paused}
@supports (animation-timeline:view()){
.ws-root[data-motion]:not([data-still]) .ws-poster-img{animation:ws-poster-drift linear both;animation-timeline:view();animation-range:cover}
.ws-root[data-motion]:not([data-still]) .ws-cine{view-timeline:--ws-cine block}
.ws-root[data-motion]:not([data-still]) .ws-ink{view-timeline:--ws-ink block}
.ws-root[data-motion]:not([data-still]) .ws-ink-word{animation:ws-cine-word linear both;animation-timeline:--ws-ink;animation-range:cover calc(16% + var(--i) / var(--n) * 28%) cover calc(24% + var(--i) / var(--n) * 28%)}
.ws-root[data-motion]:not([data-still]) .ws-cine-word{animation:ws-cine-word linear both;animation-timeline:--ws-cine;animation-range:cover calc(16% + var(--i) / var(--n) * 28%) cover calc(24% + var(--i) / var(--n) * 28%)}
.ws-root[data-motion]:not([data-still]) .ws-finale{view-timeline:--ws-finale block}
.ws-root[data-motion]:not([data-still]) .ws-tiara-line{stroke-dasharray:1 2;animation:ws-tiara-line linear both;animation-timeline:--ws-finale;animation-range:entry calc(26% + var(--at) * 44%) entry calc(52% + var(--at) * 44%)}
.ws-root[data-motion]:not([data-still]) .ws-finale .ws-tiara-gems{animation:ws-fade linear both;animation-timeline:--ws-finale;animation-range:entry 78% entry 98%}

/* Escenas fijas: solo con alto suficiente. En un celular acostado queda la versión quieta, que no aprieta nada. */
@media (min-height:34rem){
.ws-root[data-motion]:not([data-still]) [data-ready] .ws-pin-run{display:block;height:var(--run)}
.ws-root[data-motion]:not([data-still]) [data-ready] [data-pin]{position:sticky;top:var(--top,0px)}
.ws-root[data-motion]:not([data-still]) .ws-acts[data-ready]{--run:100svh}
.ws-root[data-motion]:not([data-still]) .ws-acts[data-ready] .ws-act-panel{min-height:100svh}
.ws-root[data-motion]:not([data-still]) .ws-acts[data-ready] .ws-act:not(:first-child){margin-top:-100svh}
.ws-root[data-motion]:not([data-still]) .ws-acts[data-ready] .ws-act:not(:last-child){view-timeline:--ws-act block}
.ws-root[data-motion]:not([data-still]) .ws-acts[data-ready] .ws-act:not(:last-child) .ws-act-panel{animation:ws-act-under linear both;animation-timeline:--ws-act;animation-range:contain calc(100% - 100svh) contain 100%}
.ws-root[data-motion]:not([data-still]) .ws-acts[data-ready] .ws-act:not(:last-child) .ws-act-dim{animation:ws-act-dim linear both;animation-timeline:--ws-act;animation-range:contain calc(100% - 100svh) contain 100%}

.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready]{--turns:calc(var(--n) - .3);--run:calc(var(--turns) * 96svh);view-timeline:--ws-runway block}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-stage{display:flex;flex-direction:column;min-height:100vh;perspective:1200px;perspective-origin:50% 44%}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] :is(.ws-runway-set,.ws-runway-tunnel,.ws-runway-cast){transform-style:preserve-3d}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-rail{display:block}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-cast{flex:1 1 auto;display:grid;align-items:center;max-width:none;padding:1rem 1.25rem 5.25rem}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-item{grid-area:1/1;width:100%;max-width:72rem;margin-inline:auto;animation:ws-runway-walk linear both;animation-timeline:--ws-runway;animation-range:contain calc((var(--i) - .3) / var(--turns) * 100%) contain calc((var(--i) + .9) / var(--turns) * 100%)}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-item[data-side=left]{--out:-1}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-item:first-child:not(:last-child){animation-range-start:contain calc(-.5 / var(--turns) * 100%)}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-item:last-child{animation-name:ws-runway-stay;animation-range:contain calc((var(--i) - .3) / var(--turns) * 100%) contain calc((var(--i) + .5) / var(--turns) * 100%)}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-item .ws-archway{width:auto;height:min(46svh,94cqi,max(14rem,100svh - 23rem))}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-name{margin-block:-1.5rem;padding-block:1.5rem;background-image:radial-gradient(closest-side,color-mix(in srgb,var(--s-bg) 88%,transparent) 52%,transparent)}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-name p{width:fit-content;max-width:100%;margin-inline:auto;border-radius:.5rem;background-color:color-mix(in srgb,var(--s-bg) 88%,transparent);box-shadow:0 0 .8rem .5rem color-mix(in srgb,var(--s-bg) 88%,transparent)}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-portal{display:block;inset:3% 7% -12%;animation:ws-runway-gate linear both;animation-timeline:--ws-runway;animation-range:contain calc((var(--z) - 4.4) / 6 * 100%) contain calc((var(--z) + 1.6) / 6 * 100%)}

.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready]{--run:calc(var(--n) * 40svh);view-timeline:--ws-reel block}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-stage{display:flex;align-items:center;min-height:100vh}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-film{display:flex;align-items:center;width:max-content;padding:2rem max(1.25rem,calc((100cqi - var(--ws-max)) / 2 + 2rem));animation:ws-reel linear both;animation-timeline:--ws-reel;animation-range:contain calc(100% - var(--run)) contain 100%}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-head{flex:none;width:min(84cqi,50rem);margin:0;padding:0 clamp(2rem,6cqi,6rem) 0 0}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-head .ws-t-scene{font-size:clamp(2rem,min(calc(var(--ws-word,11) * var(--ws-fit,1) * 1cqi),17svh),8.5rem)}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-track{flex:none;grid-template-columns:none;grid-template-rows:auto auto auto;grid-auto-flow:column;grid-auto-columns:max-content;gap:0;width:max-content;max-width:none;margin:0;padding:0}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-item{grid-row:1/span 3;grid-template-columns:min(80cqi,29rem) auto;padding-right:0}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-when,.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-text{padding-right:3rem}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-date{font-size:clamp(1.5rem,min(calc(var(--ws-word,11) * var(--ws-fit,1) * 1cqi),15svh),8.5rem)}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-dot{grid-column:1/-1;margin-right:0}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-body{display:contents}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-text{grid-row:3;grid-column:1;font-size:clamp(1.0625rem,2.1svh,1.25rem)}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-text .ws-h{font-size:clamp(1.6rem,3.8svh,2.4rem)}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-frame{position:relative;grid-row:1/-1;grid-column:2;display:flex;align-items:center;align-self:center;height:0;margin:0;padding-right:clamp(3rem,6cqi,6rem)}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-photo{flex:none;width:auto;height:auto;max-width:min(80cqi,46rem);max-height:min(66svh,38rem);aspect-ratio:auto}
@container (min-width:56rem){
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready]{--run:calc(var(--n) * 52svh)}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-item{grid-template-columns:minmax(33rem,max-content) auto}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-when .ws-fit{container-type:normal}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-date{max-width:44rem;font-size:min(14svh,8.5rem)}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-text{max-width:33rem}
.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-when,.ws-root[data-motion]:not([data-still]) .ws-reel[data-ready] .ws-reel-text{padding-right:5rem}
}
@container (min-width:56rem){
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-cast{padding-bottom:3rem}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-item{flex-direction:row;justify-content:center;gap:clamp(2.5rem,6cqi,6rem);text-align:left}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-item[data-side=left]{flex-direction:row-reverse;text-align:right}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-name p{margin-inline:0 auto}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-item[data-side=left] .ws-runway-name p{margin-inline:auto 0}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-item .ws-archway{height:min(74svh,46rem)}
.ws-root[data-motion]:not([data-still]) .ws-runway[data-ready] .ws-runway-name{width:auto;flex:1 1 0;max-width:41rem;margin:-2.5rem;padding:2.5rem}
}
}
}
}
@media print{.ws-gala-canvas,.ws-gala-drape,.ws-gala-pause,.ws-confetti,.ws-finale-lights{display:none}}
`;
