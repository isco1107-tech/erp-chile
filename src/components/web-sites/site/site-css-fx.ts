/**
 * Segunda hoja del renderizador: transiciones entre secciones, fondos vivos,
 * títulos animados, botones, cursor, telón de bienvenida y los diseños que se
 * mueven con el scroll. Se suma a `SITE_CSS` y sigue sus mismas reglas:
 *
 * - Texto CONSTANTE, sin comillas, `&` ni `>`: nada del usuario entra acá.
 * - Lo que entra o sigue al scroll solo corre con `data-motion` (sitio
 *   publicado o «Ver con movimiento»), sin `data-still` y dentro de
 *   `prefers-reduced-motion:no-preference`. Sin eso, cada diseño se ve completo
 *   y quieto: el estado final es SIEMPRE el estilo base.
 * - En capas grandes solo `transform`/`opacity`; lo que se repite sin fin se
 *   pausa con `data-offscreen` y se detiene con «reducir movimiento».
 * - Los rangos terminan siempre en un punto alcanzable: `entry 100%` (la
 *   sección ya entró) o `contain` de un contenedor más alto que la pantalla.
 *   Un rango `cover` a medias dejaría invisible lo último de la página.
 * - `--ws-vh` es el alto de la pantalla (`100svh`); la vista previa del editor
 *   lo cambia por el alto de su marco.
 */
export const SITE_FX_CSS = `
.ws-pin-space{display:none}

@keyframes ws-in-right{from{opacity:0;transform:translateX(36px)}to{opacity:1;transform:none}}
@keyframes ws-in-drop{from{opacity:0;transform:translateY(-34px)}to{opacity:1;transform:none}}
@keyframes ws-in-swing{from{opacity:0;transform:perspective(1200px) rotateY(-18deg) translateX(-20px)}to{opacity:1;transform:none}}
@keyframes ws-in-unfold{from{opacity:0;transform:scaleY(.8)}to{opacity:1;transform:none}}

/* Transiciones entre secciones. Salida: la sección queda fija y la siguiente (que se pinta encima) la tapa. */
@keyframes ws-out-cover{from{transform:translate3d(0,0,0)}to{transform:translate3d(0,min(100%,var(--ws-vh,100svh)),0)}}
@keyframes ws-out-recede{from{opacity:1;transform:translate3d(0,0,0) scale(1)}to{opacity:.3;transform:translate3d(0,min(100%,var(--ws-vh,100svh)),0) scale(.86)}}
@keyframes ws-out-fold{from{opacity:1;transform:translate3d(0,0,0) perspective(1400px) rotateX(0deg) scale(1)}to{opacity:.35;transform:translate3d(0,min(100%,var(--ws-vh,100svh)),0) perspective(1400px) rotateX(-24deg) scale(.88)}}
@keyframes ws-out-dissolve{from{opacity:1;transform:translate3d(0,0,0)}to{opacity:.12;transform:translate3d(0,min(100%,var(--ws-vh,100svh)),0)}}
.ws-gate{display:none;position:absolute;inset:0;z-index:4;overflow:clip;pointer-events:none}
.ws-gate span{position:absolute;top:0;bottom:0;background-color:color-mix(in oklab,var(--ws-accent) 78%,var(--ws-primary))}
.ws-gate-curtain span{width:50.5%;background-image:repeating-linear-gradient(90deg,rgb(0 0 0 / .16) 0 1px,transparent 1px 2.5rem)}
.ws-gate-curtain span:nth-child(1){left:0}
.ws-gate-curtain span:nth-child(2){right:0}
.ws-gate-blinds span{left:calc(var(--i) * 16.6667%);width:16.8%;transform-origin:50% 0}
.ws-gate-wipe span{left:-20%;width:140%}
.ws-gate-wipe span:nth-child(1){background-color:var(--ws-primary)}
@keyframes ws-gate-left{from{transform:translate3d(0,0,0)}to{transform:translate3d(-102%,0,0)}}
@keyframes ws-gate-right{from{transform:translate3d(0,0,0)}to{transform:translate3d(102%,0,0)}}
@keyframes ws-gate-blind{from{transform:scaleY(1)}to{transform:scaleY(0)}}
@keyframes ws-gate-wipe{0%{opacity:1;transform:translate3d(0,0,0) skewX(-9deg)}97%{opacity:1}100%{opacity:0;transform:translate3d(112%,0,0) skewX(-9deg)}}
.ws-root[data-clip]{overflow:clip}

/* Movimiento del fondo. */
.ws-pan{position:absolute;inset:0 -18% 0 0;will-change:transform;animation:ws-pan 34s ease-in-out infinite alternate}
.ws-pan[data-offscreen],.ws-root[data-still] .ws-pan{animation-play-state:paused}
@keyframes ws-pan{from{transform:translate3d(0,0,0)}to{transform:translate3d(-15.2%,0,0)}}
.ws-scrollzoom{position:absolute;inset:0;transform-origin:50% 50%}
@keyframes ws-scrollzoom{from{transform:scale(1)}to{transform:scale(1.28)}}

/* Fondos vivos. */
.ws-sky,.ws-waves,.ws-beams,.ws-horizon,.ws-fall{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.ws-sky-layer{position:absolute;inset:0;background-size:300px 300px;background-image:radial-gradient(circle at 12% 18%,var(--star) 0 1px,transparent 1.6px),radial-gradient(circle at 68% 9%,var(--star) 0 .8px,transparent 1.4px),radial-gradient(circle at 41% 37%,var(--star) 0 1.3px,transparent 2px),radial-gradient(circle at 88% 44%,var(--star) 0 .9px,transparent 1.5px),radial-gradient(circle at 23% 71%,var(--star) 0 1px,transparent 1.6px),radial-gradient(circle at 57% 83%,var(--star) 0 1.4px,transparent 2.1px),radial-gradient(circle at 93% 91%,var(--star) 0 .8px,transparent 1.4px);--star:color-mix(in srgb,var(--s-fg) 75%,transparent);animation:ws-twinkle 5s ease-in-out infinite alternate}
.ws-sky-2{background-size:430px 430px;background-position:120px 60px;--star:color-mix(in srgb,var(--s-mark) 90%,#fff);animation-duration:7.5s;animation-direction:alternate-reverse}
.ws-sky-3{background-size:560px 560px;background-position:-90px 200px;animation-duration:9s}
.ws-comet{position:absolute;top:var(--y);left:var(--x);width:9rem;height:2px;border-radius:2px;opacity:0;background-image:linear-gradient(90deg,color-mix(in srgb,var(--s-fg) 90%,transparent),transparent);animation:ws-comet 11s linear var(--d) infinite}
@keyframes ws-twinkle{from{opacity:.35}to{opacity:1}}
@keyframes ws-comet{0%{opacity:0;transform:rotate(-24deg) translate3d(12rem,0,0)}2%{opacity:1}9%{opacity:0;transform:rotate(-24deg) translate3d(-26rem,0,0)}100%{opacity:0;transform:rotate(-24deg) translate3d(-26rem,0,0)}}
.ws-waves svg{position:absolute;left:0;bottom:-1px;width:200%;height:min(46%,18rem);fill:color-mix(in srgb,var(--s-mark) 15%,transparent);will-change:transform;animation:ws-wave-run 26s linear infinite}
.ws-waves svg:nth-child(2){height:min(36%,14rem);fill:color-mix(in srgb,var(--s-mark) 20%,transparent);animation-duration:18s;animation-direction:reverse}
.ws-waves svg:nth-child(3){height:min(24%,10rem);fill:color-mix(in srgb,var(--s-fg) 9%,transparent);animation-duration:13s}
@keyframes ws-wave-run{from{transform:translate3d(0,0,0)}to{transform:translate3d(-50%,0,0)}}
.ws-beam{position:absolute;top:-22%;left:var(--x);width:var(--s);height:155%;transform-origin:50% 0;opacity:.5;background-image:radial-gradient(ellipse 46% 88% at 50% 0%,color-mix(in srgb,var(--s-mark) 70%,transparent),transparent);animation:ws-beam var(--t) ease-in-out var(--d) infinite alternate}
@keyframes ws-beam{from{opacity:.24;transform:rotate(var(--a))}to{opacity:.62;transform:rotate(var(--b))}}
.ws-horizon-sun{position:absolute;left:50%;bottom:38%;width:min(24rem,62%);aspect-ratio:2/1;transform:translateX(-50%);border-radius:999px 999px 0 0;opacity:.55;background-image:repeating-linear-gradient(to top,var(--s-bg) 0 3px,transparent 3px 20px),linear-gradient(to top,color-mix(in oklab,var(--ws-accent) 70%,var(--ws-primary)),color-mix(in srgb,var(--ws-accent) 70%,#ffd27a))}
.ws-horizon-floor{position:absolute;left:0;right:0;bottom:0;height:38%;overflow:hidden;perspective:220px;perspective-origin:50% 0;border-top:1px solid color-mix(in srgb,var(--s-mark) 75%,transparent)}
.ws-horizon-grid{position:absolute;left:-60%;right:-60%;top:-64px;height:calc(260% + 64px);transform-origin:50% 64px;background-image:linear-gradient(color-mix(in srgb,var(--s-mark) 62%,transparent) 1.5px,transparent 1.5px),linear-gradient(90deg,color-mix(in srgb,var(--s-mark) 62%,transparent) 1.5px,transparent 1.5px);background-size:64px 64px;background-position:50% 0;will-change:transform;animation:ws-horizon 3.2s linear infinite}
.ws-horizon-haze{position:absolute;left:0;right:0;bottom:0;height:40%;background-image:linear-gradient(to bottom,transparent,color-mix(in srgb,var(--s-bg) 72%,transparent))}
@keyframes ws-horizon{from{transform:rotateX(68deg) translate3d(0,0,0)}to{transform:rotateX(68deg) translate3d(0,64px,0)}}
.ws-fall{container-type:size}
.ws-flake{position:absolute;left:var(--x);top:-6%;width:var(--s);height:var(--s);border-radius:50%;opacity:0;background-image:radial-gradient(closest-side,var(--flake) 45%,transparent);--flake:color-mix(in srgb,var(--s-fg) 80%,transparent);animation:ws-fall var(--t) linear var(--d) infinite}
.ws-confetto{height:calc(var(--s) * .45);border-radius:2px;background-image:none;background-color:var(--flake)}
.ws-confetto-0{--flake:var(--ws-accent)}
.ws-confetto-1{--flake:#f5c542}
.ws-confetto-2{--flake:color-mix(in oklab,var(--ws-accent) 45%,#3aa7ff)}
.ws-confetto-3{--flake:color-mix(in oklab,var(--ws-primary) 40%,#ff7a59)}
@keyframes ws-fall{0%{opacity:0;transform:translate3d(0,0,0) rotate(0deg)}7%{opacity:.9}50%{transform:translate3d(var(--dx),56cqh,0) rotate(var(--r))}92%{opacity:.8}100%{opacity:0;transform:translate3d(0,112cqh,0) rotate(calc(var(--r) * 2))}}
:is(.ws-sky,.ws-waves,.ws-beams,.ws-horizon,.ws-fall)[data-offscreen] :is(.ws-sky-layer,.ws-comet,svg,.ws-beam,.ws-horizon-grid,.ws-flake),.ws-root[data-still] :is(.ws-sky-layer,.ws-comet,.ws-waves svg,.ws-beam,.ws-horizon-grid,.ws-flake){animation-play-state:paused}

/* Títulos. */
.ws-letter,.ws-roll,.ws-mask,.ws-mask-in{display:inline-block}
.ws-roll,.ws-mask,.ws-mask-in{max-width:100%}
.ws-letters{display:inline-block;max-width:100%}
.ws-caret{display:none}
@keyframes ws-letter-in{from{opacity:0;transform:translate3d(0,.5em,0) scale(.7)}}
@keyframes ws-mask-up{from{transform:translate3d(0,130%,0)}}
@keyframes ws-roll-in{from{opacity:0;transform:perspective(700px) translate3d(0,.35em,0) rotateX(-88deg)}}
@keyframes ws-type-in{0%{opacity:0}1%,99%{opacity:1;box-shadow:.07em 0 0 0 var(--s-mark)}100%{opacity:1;box-shadow:none}}
@keyframes ws-caret{0%,49%{opacity:1}50%,100%{opacity:0}}

/* Tarjetas y botones al pasar el mouse. */
.ws-root[data-hover=shine] :is(.ws-card-hover,.grid .ws-card):not(:has(form)){background-image:linear-gradient(115deg,transparent 42%,color-mix(in srgb,var(--s-mark) 26%,transparent) 50%,transparent 58%);background-size:260% 100%;background-position:125% 0;background-repeat:no-repeat;transition:background-position .9s ease,transform .2s ease,border-color .2s ease}
.ws-root[data-hover=shine] :is(.ws-card-hover,.grid .ws-card):not(:has(form)):hover{background-position:-60% 0;border-color:color-mix(in srgb,var(--s-mark) 60%,var(--s-line))}
.ws-root[data-hover=offset] :is(.ws-card-hover,.grid .ws-card):not(:has(form)):hover{transform:translate(-5px,-5px);box-shadow:9px 9px 0 var(--s-mark);border-color:var(--s-mark)}
.ws-root:is([data-btn-fx=shine],[data-btn-fx=fill]) .ws-btn{position:relative;isolation:isolate;overflow:clip}
.ws-root[data-btn-fx=shine] .ws-btn::after{content:counter(ws-x,none);position:absolute;inset:0;pointer-events:none;transform:translate3d(-130%,0,0) skewX(-20deg);background-image:linear-gradient(90deg,transparent,rgb(255 255 255 / .5),transparent)}
.ws-root[data-btn-fx=shine] .ws-btn:is(:hover,:focus-visible)::after{transform:translate3d(130%,0,0) skewX(-20deg);transition:transform .75s ease}
.ws-root[data-btn-fx=fill] .ws-btn::before{content:counter(ws-x,none);position:absolute;inset:-2px;z-index:-1;pointer-events:none;background-color:var(--s-fg);transform:scaleX(0);transform-origin:100% 50%;transition:transform .42s cubic-bezier(.65,0,.35,1)}
.ws-root[data-btn-fx=fill] .ws-btn:is(:hover,:focus-visible){color:var(--s-bg);border-color:var(--s-fg)}
.ws-root[data-btn-fx=fill] .ws-btn:is(:hover,:focus-visible)::before{transform:scaleX(1);transform-origin:0 50%}
.ws-root[data-btn-fx=arrow] .ws-btn-main::after{content:counter(ws-x,none);flex:none;width:.5em;height:.5em;margin-left:.1em;border-top:2px solid currentColor;border-right:2px solid currentColor;transform:rotate(45deg);transition:transform .25s cubic-bezier(.2,.8,.2,1)}
.ws-root[data-btn-fx=arrow] .ws-btn-main:is(:hover,:focus-visible)::after{transform:translate3d(.4em,0,0) rotate(45deg)}
.ws-root[data-btn-fx=magnetic] .ws-btn{translate:var(--ws-bx,0px) var(--ws-by,0px);transition:translate .28s cubic-bezier(.2,.8,.2,1),transform .18s ease,box-shadow .18s ease,background-color .18s ease,color .18s ease,border-color .18s ease}

/* Acompañante del mouse: lo enciende CursorFx solo con mouse de verdad. */
.ws-cursor{position:fixed;left:0;top:0;z-index:75;pointer-events:none;opacity:0;border-radius:50%;transition:opacity .25s ease}
.ws-cursor[data-on]{opacity:1}
.ws-cursor-ring{width:2.4rem;height:2.4rem;margin:-1.2rem 0 0 -1.2rem;border:2px solid var(--ws-accent)}
.ws-cursor-dot{width:.85rem;height:.85rem;margin:-.425rem 0 0 -.425rem;background-color:color-mix(in srgb,var(--ws-accent) 75%,transparent)}
.ws-cursor-glow{width:30rem;height:30rem;margin:-15rem 0 0 -15rem;z-index:35;background-image:radial-gradient(closest-side,color-mix(in srgb,var(--ws-accent) 17%,transparent),transparent)}

/* Telón de bienvenida. */
.ws-intro{display:none;position:fixed;inset:0;z-index:90;pointer-events:none;place-items:center;overflow:clip;color:var(--ws-on-primary)}
.ws-intro-panel{position:absolute;inset:0;background-color:var(--ws-primary)}
.ws-intro-doors .ws-intro-panel{right:49.9%}
.ws-intro-doors .ws-intro-panel + .ws-intro-panel{right:0;left:49.9%}
.ws-intro-brand{position:relative;display:flex;flex-direction:column;align-items:center;gap:1.1rem;max-width:80%;padding:0 1rem;text-align:center;font-family:var(--ws-heading-font);font-size:clamp(1.5rem,5vw,3.2rem);font-weight:var(--ws-heading-weight,700);line-height:1.1}
.ws-intro-brand img{max-height:5.5rem;max-width:14rem;object-fit:contain}
.ws-intro-line{width:7rem;height:3px;border-radius:3px;background-color:var(--ws-mark-primary);transform-origin:0 50%}
@keyframes ws-intro-gone{to{visibility:hidden}}
@keyframes ws-intro-brand{0%{opacity:0;transform:translate3d(0,1rem,0)}35%,75%{opacity:1;transform:none}100%{opacity:0;transform:translate3d(0,-1rem,0)}}
@keyframes ws-intro-line{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes ws-intro-lift{to{transform:translate3d(0,-101%,0)}}
@keyframes ws-intro-left{to{transform:translate3d(-101%,0,0)}}
@keyframes ws-intro-right{to{transform:translate3d(101%,0,0)}}
@keyframes ws-intro-fade{to{opacity:0}}

.ws-marquee-rev .ws-marquee-track{animation-direction:reverse}

/* Portada «Cine». */
.ws-under-header:is([data-ws-variant=cinema],[data-ws-variant=wall]){padding-top:0}
.ws-cine-pin{position:relative;display:grid;grid-template-columns:minmax(0,1fr);align-items:center;min-height:min(calc(var(--ws-vh,100svh) * .92),52rem);overflow:clip;background-color:var(--s-bg)}
.ws-cine-frame{position:absolute;inset:0;overflow:clip;background-color:var(--ws-dark)}
.ws-cine-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ws-cine-shade{position:absolute;inset:0;background-image:linear-gradient(to top,rgb(0 0 0 / .72),rgb(0 0 0 / .38) 55%,rgb(0 0 0 / .5))}
.ws-cine-copy{position:relative;width:100%;max-width:var(--ws-max);margin-inline:auto;padding:7rem 1.25rem 5rem}
@container (min-width:42rem){.ws-cine-copy{padding-inline:2rem}}
@keyframes ws-cine-frame{from{transform:scale(.82)}to{transform:scale(1.06)}}
@keyframes ws-cine-img{from{transform:scale(1.35)}to{transform:scale(1)}}

/* Portada «Muro en 3D». */
.ws-wall{position:relative;isolation:isolate;overflow:clip;display:grid;grid-template-columns:minmax(0,1fr);align-items:center;min-height:min(calc(var(--ws-vh,100svh) * .92),52rem);background-color:var(--s-bg)}
.ws-wall-scene{position:absolute;inset:0;z-index:-1;overflow:clip}
.ws-wall-plane{position:absolute;left:50%;top:50%;width:max(130%,64rem);display:flex;align-items:flex-start;gap:1.25rem;transform:translate(-50%,-50%) perspective(1600px) rotateX(34deg) rotateZ(-16deg)}
.ws-wall-col{flex:1 1 0;min-width:0;will-change:transform;animation:ws-wall-run var(--t) linear infinite}
.ws-wall-col:nth-child(even){animation-direction:reverse}
.ws-wall-img{display:block;width:100%;aspect-ratio:3/4;margin-bottom:1.25rem;object-fit:cover;border-radius:calc(var(--ws-radius) * 1.2)}
.ws-wall-shade{position:absolute;inset:0;z-index:-1;background-image:linear-gradient(rgb(0 0 0 / .45),rgb(0 0 0 / .45)),radial-gradient(ellipse 85% 75% at 50% 50%,color-mix(in srgb,var(--s-bg) 72%,transparent),color-mix(in srgb,var(--s-bg) 35%,transparent) 65%,var(--s-bg))}
.ws-wall-copy{width:100%;max-width:var(--ws-max);margin-inline:auto;padding:7rem 1.25rem 5rem}
.ws-wall-scene[data-offscreen] .ws-wall-col,.ws-root[data-still] .ws-wall-col{animation-play-state:paused}
@keyframes ws-wall-run{from{transform:translate3d(0,0,0)}to{transform:translate3d(0,-50%,0)}}

/* Texto «Manifiesto». */
.ws-mani-pin{display:grid;grid-template-columns:minmax(0,1fr);align-content:center}
.ws-mani-text{font-family:var(--ws-heading-font);font-weight:var(--ws-heading-weight,700);letter-spacing:-.01em;line-height:1.28;font-size:clamp(1.3rem,calc(4.4cqi * var(--ws-fit,1)),3rem)}
.ws-mani-text[data-long]{font-size:clamp(1.15rem,calc(3cqi * var(--ws-fit,1)),1.9rem);line-height:1.45}
.ws-mani-text p + p{margin-top:1.1em}
@keyframes ws-lit{from{opacity:.16}to{opacity:1}}

/* Galería: «Abanico 3D» y «Columnas flotantes». */
.ws-cover-cell{scroll-snap-align:center}
.ws-cover .ws-noscroll{scroll-padding-inline:0;padding-inline:17%;margin-inline:0;padding-block:1.5rem}
@container (min-width:42rem){.ws-cover .ws-noscroll{padding-inline:30%}}
@keyframes ws-coverflow{0%,24%{opacity:.6;transform:perspective(900px) translate3d(-26%,0,0) rotateY(-50deg) scale(.8)}50%{opacity:1;transform:perspective(900px) translate3d(0,0,0) rotateY(0deg) scale(1)}76%,100%{opacity:.6;transform:perspective(900px) translate3d(26%,0,0) rotateY(50deg) scale(.8)}}
.ws-drift{display:grid;gap:.75rem;grid-template-columns:repeat(var(--cols-sm,2),minmax(0,1fr))}
.ws-drift-col{display:flex;min-width:0;flex-direction:column;gap:.75rem}
@container (min-width:42rem){.ws-drift{gap:1rem;grid-template-columns:repeat(var(--cols,3),minmax(0,1fr))}.ws-drift-col{gap:1rem}}
@keyframes ws-drift-up{from{transform:translate3d(0,3.5rem,0)}to{transform:translate3d(0,-3.5rem,0)}}
@keyframes ws-drift-down{from{transform:translate3d(0,-3.5rem,0)}to{transform:translate3d(0,3.5rem,0)}}

/* «Recorrido horizontal»: sin movimiento es una fila que se desliza con el dedo. */
.ws-hs-pin{display:flex;flex-direction:column;justify-content:center;gap:2rem;padding-block:var(--ws-section-y)}
.ws-hs-head{width:100%;max-width:var(--ws-max);margin-inline:auto;padding-inline:1.25rem}
.ws-hs-view{overflow-x:auto;scroll-snap-type:x proximity;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--s-fg) 35%,transparent) transparent}
.ws-hs-track{display:flex;width:max-content;min-width:100%;align-items:stretch;gap:1rem;padding-inline:1.25rem;padding-bottom:.5rem}
.ws-hs-item{flex:none;scroll-snap-align:center;width:min(82cqi,20rem)}
/* El ancho mínimo sostiene la fila mientras la foto carga (y el marcador de la miniatura). */
.ws-hs-shot{width:auto;min-width:min(60cqi,14rem);height:min(calc(var(--ws-vh,100svh) * .52),26rem);max-width:82cqi;object-fit:cover;border-radius:calc(var(--ws-radius) * 1.2)}
@container (min-width:42rem){.ws-hs-head{padding-inline:2rem}.ws-hs-track{gap:1.5rem;padding-inline:max(2rem,calc((100cqi - var(--ws-max)) / 2 + 2rem))}.ws-hs-item{width:26rem}}
@keyframes ws-hs{from{transform:translate3d(0,0,0)}to{transform:translate3d(calc(-100% + 100cqi),0,0)}}

/* «Relato»: foto fija que cambia con cada idea. En el celular, cada idea con su foto. */
.ws-story-media{display:none}
.ws-story-item + .ws-story-item{margin-top:3rem}
@container (min-width:48rem){
.ws-story{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:3.5rem}
.ws-story-media{display:block}
.ws-story-stack{position:sticky;top:calc(var(--ws-vh,100svh) * .14);height:min(calc(var(--ws-vh,100svh) * .72),38rem);overflow:clip;border-radius:calc(var(--ws-radius) * 1.4);background-color:var(--s-card)}
.ws-story-shot{position:absolute;inset:0;opacity:0}
.ws-story-shot[data-active]{opacity:1}
.ws-story-inline{display:none}
.ws-story-item{display:flex;flex-direction:column;justify-content:center;min-height:calc(var(--ws-vh,100svh) * .62)}
.ws-story-item + .ws-story-item{margin-top:0}
.ws-root[data-still] .ws-story-item{min-height:0;padding-block:1.75rem}
.ws-root[data-still] .ws-story-stack{height:32rem}
}

/* «Tarjetas apiladas». */
.ws-root .ws-stack-card{background-color:color-mix(in srgb,var(--s-fg) 5%,var(--s-bg))}
.ws-stack-card + .ws-stack-card{margin-top:1.5rem}

/* «Paneles»: en pantallas anchas se abre uno; en el celular van todos abiertos. */
.ws-panels{display:flex;flex-direction:column;gap:.75rem}
.ws-panels + .ws-panels{margin-top:.75rem}
.ws-panel{position:relative;display:flex;min-width:0;min-height:15rem;overflow:clip;border-radius:calc(var(--ws-radius) * 1.4)}
.ws-panel-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ws-panel-shade{position:absolute;inset:0;background-image:linear-gradient(to top,rgb(0 0 0 / .84),rgb(0 0 0 / .3) 60%,rgb(0 0 0 / .12))}
.ws-panel-tab{display:none}
.ws-panel-body{position:relative;display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-start;width:100%;padding:1.5rem;text-align:left}
@container (min-width:48rem){
.ws-panels{flex-direction:row;height:30rem}
.ws-panel{flex:1 1 0;min-width:3.75rem;min-height:0}
.ws-panel[data-active]{flex-grow:var(--grow,6)}
.ws-panel-tab{position:absolute;inset:0;z-index:2;display:flex;align-items:flex-end;justify-content:center;width:100%;padding:1.4rem .5rem;border:0;background:none;color:inherit;font:inherit;cursor:pointer}
.ws-panel-tab span{max-height:100%;overflow:hidden;writing-mode:vertical-rl;transform:rotate(180deg);font-family:var(--ws-heading-font);font-size:1.15rem;font-weight:var(--ws-heading-weight,700);line-height:1.2;white-space:nowrap;text-overflow:ellipsis}
.ws-panel[data-active] .ws-panel-tab{pointer-events:none}
.ws-panel[data-active] .ws-panel-tab span{opacity:0}
.ws-root .ws-panel-tab:focus-visible{outline-offset:-5px}
.ws-panel-body{position:absolute;left:0;bottom:0;width:min(30rem,100%);padding:2rem}
.ws-panel:not([data-active]) .ws-panel-body{visibility:hidden}
}

/* Foto ampliada. */
.ws-zoomable{display:block;width:100%;height:100%;padding:0;border:0;background:none;font:inherit;color:inherit;cursor:zoom-in;border-radius:var(--ws-radius)}
.ws-lb{width:100vw;max-width:none;height:100dvh;max-height:none;margin:0;padding:0;border:0;background-color:rgb(8 10 14 / .94);color:#fff}
.ws-lb::backdrop{background-color:transparent}
.ws-lb-stage{display:flex;width:100%;height:100%;flex-direction:column;align-items:center;justify-content:center;gap:1rem;padding:3.75rem 1rem 1.5rem}
.ws-lb-img{min-height:0;max-width:100%;max-height:100%;object-fit:contain;border-radius:.4rem}
.ws-lb-caption{flex:none;max-width:46rem;text-align:center;overflow-wrap:anywhere}
.ws-lb-btn{position:absolute;z-index:1;display:grid;place-items:center;width:2.9rem;height:2.9rem;border-radius:999px;border:1px solid rgb(255 255 255 / .4);background-color:rgb(0 0 0 / .55);color:#fff;cursor:pointer}
.ws-lb-btn:hover{background-color:rgb(255 255 255 / .18)}
.ws-lb-btn:focus-visible{outline:2px solid #fff;outline-offset:2px}

@media screen and (prefers-reduced-motion:no-preference){
.ws-root[data-motion]:not([data-still]) .ws-letter{animation:ws-letter-in .6s cubic-bezier(.2,.75,.25,1) both;animation-delay:calc(var(--w,0) * 24ms + 100ms)}
.ws-root[data-motion]:not([data-still]) .ws-mask{overflow:clip;margin-block:-.22em;padding-block:.22em;vertical-align:top}
.ws-root[data-motion]:not([data-still]) .ws-mask-in{animation:ws-mask-up .95s cubic-bezier(.2,.75,.2,1) both;animation-delay:calc(var(--w,0) * 80ms + 120ms)}
.ws-root[data-motion]:not([data-still]) .ws-roll{transform-origin:50% 100%;animation:ws-roll-in .9s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--w,0) * 90ms + 120ms)}
.ws-root[data-motion]:not([data-still])[data-title-fx=type] .ws-letter{animation:ws-type-in 60ms linear both;animation-delay:calc(var(--w,0) * 45ms + 250ms)}
.ws-root[data-motion]:not([data-still]) .ws-caret{display:inline-block;width:.07em;height:.9em;margin-left:.06em;vertical-align:-.08em;background-color:var(--s-mark);opacity:0;animation:ws-caret .9s linear 5;animation-delay:calc(var(--w,0) * 45ms + 280ms)}
.ws-root[data-motion]:not([data-still]) [data-fx=wait] :is(.ws-word,.ws-letter,.ws-roll,.ws-mask-in,.ws-marker,.ws-caret){animation:none;opacity:0}
.ws-root[data-motion]:not([data-still]) .ws-story-shot{transform:scale(1.07);transition:opacity .7s ease,transform 1.2s cubic-bezier(.2,.7,.2,1)}
.ws-root[data-motion]:not([data-still]) .ws-story-shot[data-active]{transform:none}
.ws-root[data-motion]:not([data-still]) .ws-panel{transition:flex-grow .6s cubic-bezier(.3,.8,.2,1)}
.ws-root[data-motion]:not([data-still]) .ws-panel[data-active] .ws-panel-body{animation:ws-panel-in .6s ease .15s both}
.ws-root[data-motion]:not([data-still]) .ws-lb-img{animation:ws-lb-in .3s ease both}
html:not([data-ws-seen]) .ws-root[data-motion] .ws-intro{display:grid;animation:ws-intro-gone 0s linear 2.3s forwards}
html:not([data-ws-seen]) .ws-intro-brand{animation:ws-intro-brand 1.5s ease both}
html:not([data-ws-seen]) .ws-intro-line{animation:ws-intro-line .9s cubic-bezier(.65,0,.35,1) .3s both}
html:not([data-ws-seen]) .ws-intro-lift .ws-intro-panel{animation:ws-intro-lift .8s cubic-bezier(.76,0,.24,1) 1.4s forwards}
html:not([data-ws-seen]) .ws-intro-fade .ws-intro-panel{animation:ws-intro-fade .7s ease 1.4s forwards}
html:not([data-ws-seen]) .ws-intro-doors .ws-intro-panel{animation:ws-intro-left .85s cubic-bezier(.76,0,.24,1) 1.4s forwards}
html:not([data-ws-seen]) .ws-intro-doors .ws-intro-panel + .ws-intro-panel{animation-name:ws-intro-right}
@supports (animation-timeline:view()){
.ws-root[data-anim=right] .ws-section:not([data-reveal]) .ws-reveal,.ws-root[data-motion] .ws-section[data-reveal=right] .ws-reveal{animation:ws-in-right linear both;animation-timeline:view();animation-range:entry 0% entry 40%}
.ws-root[data-anim=drop] .ws-section:not([data-reveal]) .ws-reveal,.ws-root[data-motion] .ws-section[data-reveal=drop] .ws-reveal{animation:ws-in-drop linear both;animation-timeline:view();animation-range:entry 0% entry 40%}
.ws-root[data-anim=swing] .ws-section:not([data-reveal]) .ws-reveal,.ws-root[data-motion] .ws-section[data-reveal=swing] .ws-reveal{transform-origin:0 50%;animation:ws-in-swing linear both;animation-timeline:view();animation-range:entry 0% entry 45%}
.ws-root[data-anim=unfold] .ws-section:not([data-reveal]) .ws-reveal,.ws-root[data-motion] .ws-section[data-reveal=unfold] .ws-reveal{transform-origin:50% 0;animation:ws-in-unfold linear both;animation-timeline:view();animation-range:entry 0% entry 45%}
.ws-root[data-motion]:not([data-still]) .ws-section:is([data-transition=cover],[data-transition=recede],[data-transition=fold],[data-transition=dissolve]){transform-origin:50% max(50%,calc(100% - var(--ws-vh,100svh) * .5));animation:ws-out-cover linear both;animation-timeline:view();animation-range:exit 0% exit 100%}
.ws-root[data-motion]:not([data-still]) .ws-section[data-transition=recede]{animation-name:ws-out-recede}
.ws-root[data-motion]:not([data-still]) .ws-section[data-transition=fold]{animation-name:ws-out-fold}
.ws-root[data-motion]:not([data-still]) .ws-section[data-transition=dissolve]{animation-name:ws-out-dissolve}
.ws-root[data-motion]:not([data-still]) .ws-gate{display:block}
.ws-root[data-motion]:not([data-still]) .ws-gate span{animation:ws-gate-left linear both;animation-timeline:view();animation-range:entry 20% entry 92%}
.ws-root[data-motion]:not([data-still]) .ws-gate-curtain span:nth-child(2){animation-name:ws-gate-right}
.ws-root[data-motion]:not([data-still]) .ws-gate-blinds span{animation-name:ws-gate-blind;animation-range:entry calc(10% + var(--i) * 6%) entry calc(62% + var(--i) * 6%)}
.ws-root[data-motion]:not([data-still]) .ws-gate-wipe span{animation-name:ws-gate-wipe;animation-range:entry 28% entry 96%}
.ws-root[data-motion]:not([data-still]) .ws-gate-wipe span:nth-child(2){animation-range:entry 12% entry 80%}
.ws-root[data-motion]:not([data-still]) .ws-scrollzoom{animation:ws-scrollzoom linear both;animation-timeline:view();animation-range:cover 0% cover 100%}
@media (min-height:30rem){
.ws-root[data-motion]:not([data-still]) .ws-cine{view-timeline:--ws-cine block}
.ws-root[data-motion]:not([data-still]) .ws-cine-pin{position:sticky;top:0;min-height:var(--ws-vh,100svh)}
.ws-root[data-motion]:not([data-still]) .ws-cine .ws-pin-space{display:block;height:calc(var(--ws-vh,100svh) * .7)}
.ws-root[data-motion]:not([data-still]) .ws-cine-frame{border-radius:1.75rem;animation:ws-cine-frame linear both;animation-timeline:--ws-cine;animation-range:contain 0% contain 85%}
.ws-root[data-motion]:not([data-still]) .ws-cine-img{animation:ws-cine-img linear both;animation-timeline:--ws-cine;animation-range:contain 0% contain 85%}
.ws-root[data-motion]:not([data-still]) .ws-mani{view-timeline:--ws-mani block}
.ws-root[data-motion]:not([data-still]) .ws-mani-pin{position:sticky;top:0;min-height:var(--ws-vh,100svh)}
.ws-root[data-motion]:not([data-still]) .ws-mani .ws-pin-space{display:block;height:calc(var(--ws-vh,100svh) * .9)}
.ws-root[data-motion]:not([data-still]) .ws-lit{animation:ws-lit linear both;animation-timeline:--ws-mani;animation-range:contain calc(var(--p,0) * 76%) contain calc(var(--p,0) * 76% + 14%)}
}
.ws-root[data-motion]:not([data-still]) .ws-cover-item{animation:ws-coverflow linear both;animation-timeline:view(inline);animation-range:cover 0% cover 100%}
.ws-root[data-motion]:not([data-still]) .ws-drift{view-timeline:--ws-drift block;padding-block:3.5rem}
.ws-root[data-motion]:not([data-still]) .ws-drift-col{animation:ws-drift-up linear both;animation-timeline:--ws-drift;animation-range:cover 0% cover 100%}
.ws-root[data-motion]:not([data-still]) .ws-drift-col:nth-child(even){animation-name:ws-drift-down}
@media (min-height:34rem){
@container (min-width:48rem){
.ws-root[data-motion]:not([data-still]) .ws-hs:not([data-tall]){view-timeline:--ws-hs block}
.ws-root[data-motion]:not([data-still]) .ws-hs:not([data-tall]) .ws-hs-pin{position:sticky;top:0;min-height:var(--ws-vh,100svh);gap:1.5rem;padding-block:5.25rem 1.5rem}
.ws-root[data-motion]:not([data-still]) .ws-hs:not([data-tall]) header{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);align-items:end;column-gap:3rem;max-width:none}
.ws-root[data-motion]:not([data-still]) .ws-hs:not([data-tall]) .ws-hs-media{aspect-ratio:auto;height:calc(var(--ws-vh,100svh) * .27) !important}
.ws-root[data-motion]:not([data-still]) .ws-hs:not([data-tall]) .ws-hs-view{overflow:clip}
.ws-root[data-motion]:not([data-still]) .ws-hs:not([data-tall]) .ws-hs-track{will-change:transform;animation:ws-hs linear both;animation-timeline:--ws-hs;animation-range:contain 4% contain 96%}
.ws-root[data-motion]:not([data-still]) .ws-hs:not([data-tall]) .ws-pin-space{display:block;height:calc(var(--ws-vh,100svh) * (.4 + var(--n,3) * .24))}
.ws-root[data-motion]:not([data-still]) .ws-stack-card{position:sticky;top:calc(5.5rem + var(--i,0) * .85rem)}
}
}
}
}
@keyframes ws-panel-in{from{opacity:0;transform:translate3d(0,1rem,0)}}
@keyframes ws-lb-in{from{opacity:0;transform:scale(.96)}}
@media (prefers-reduced-motion:reduce){
.ws-pan,.ws-sky-layer,.ws-waves svg,.ws-beam,.ws-horizon-grid,.ws-wall-col{animation:none}
.ws-comet{animation:none;opacity:0}
.ws-beam{transform:rotate(var(--a))}
.ws-horizon-grid{transform:rotateX(68deg)}
.ws-flake{animation:none;opacity:.6;top:calc(var(--y) * 1%);transform:rotate(var(--r))}
.ws-root[data-hover=shine] :is(.ws-card-hover,.grid .ws-card),.ws-root[data-btn-fx] .ws-btn,.ws-root[data-btn-fx] .ws-btn::before,.ws-root[data-btn-fx] .ws-btn::after{transition:none}
.ws-root[data-hover=offset] :is(.ws-card-hover,.grid .ws-card):not(:has(form)):hover{transform:none}
.ws-root[data-btn-fx=magnetic] .ws-btn{translate:none}
.ws-cursor{display:none}
}
@media print{.ws-sky,.ws-waves,.ws-beams,.ws-horizon,.ws-fall,.ws-gate,.ws-cursor,.ws-intro,.ws-wall-scene{display:none}}
`;
