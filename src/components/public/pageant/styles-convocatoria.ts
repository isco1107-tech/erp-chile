import { withFontAdjust } from './styles';

/**
 * Hoja de la página de convocatoria (`options.focus = 'convocatoria'`): cambia
 * la composición y las prioridades; la letra y los colores siguen al estilo del
 * sitio. Va DESPUÉS de la hoja base y de «Festival» y ANTES de la tipografía y
 * la paleta, que siguen mandando. Cada `&` es el contenedor con el enfoque
 * puesto: nada de esta hoja toca un sitio con el enfoque «El certamen».
 *
 * Solo se anima lo que responde a un toque (`transform` en el ícono de las
 * preguntas y el color de los controles): el contenido no entra al bajar.
 */
const SCOPE = `.pgs[data-focus='convocatoria']`;

/** El formulario de la convocatoria: en su página y en `/register/candidate/[token]`. */
const FORM_RULES = `
/* ── Formulario ── */
& .pgs-conv-form { display: flex; flex-direction: column; gap: 2rem; }
& .pgs-conv-form fieldset { display: flex; flex-direction: column; gap: 1rem; min-width: 0; margin: 0; padding: 0; border: 0; }
& .pgs-conv-form legend { margin-bottom: 1rem; padding: 0; font-size: 1.125rem; font-weight: 600; color: var(--on-night); }
& .pgs-conv-form .pgs-field label { font-size: 0.9375rem; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--on-night); }
& .pgs-conv-form .pgs-field label span { font-weight: 400; letter-spacing: 0; color: var(--on-night-dim); }
& .pgs-conv-form .pgs-field input, & .pgs-conv-form .pgs-field select, & .pgs-conv-form .pgs-field textarea { min-height: 3rem; border: 1px solid color-mix(in srgb, var(--on-night) 30%, transparent); border-radius: 0.75rem; background-color: var(--conv-field); color: var(--on-night); font-size: 1rem; }
& .pgs-conv-form .pgs-field input::placeholder, & .pgs-conv-form .pgs-field textarea::placeholder { color: color-mix(in srgb, var(--on-night) 55%, transparent); }
& .pgs-conv-form .pgs-field select option { background: var(--night-2); color: var(--on-night); }
& .pgs-conv-form .pgs-field input:focus, & .pgs-conv-form .pgs-field select:focus, & .pgs-conv-form .pgs-field textarea:focus { border-color: var(--a); box-shadow: 0 0 0 3px color-mix(in srgb, var(--a) 35%, transparent); }
& .pgs-conv-form .pgs-field.has-error input, & .pgs-conv-form .pgs-field.has-error select, & .pgs-conv-form .pgs-field.has-error textarea { border-color: var(--copihue); }
& .pgs-conv-form .pgs-field-error, & .pgs-conv-form .pgs-form-error { font-size: 0.875rem; color: var(--copihue); }
& .pgs-conv-hint { margin: 0; font-size: 0.875rem; color: var(--on-night-dim); }
& .pgs-conv-label { margin: 0; font-size: 0.9375rem; font-weight: 500; color: var(--on-night); }
& .pgs-conv-count { display: inline-block; font-variant-numeric: tabular-nums; white-space: nowrap; }
& .pgs-conv-row { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; }
@media (min-width: 640px) { & .pgs-conv-row { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
& .pgs-conv-file { display: flex; flex-direction: column; align-items: flex-start; gap: 0.75rem; }
& .pgs-conv-file-input { position: absolute; width: 1px; height: 1px; overflow: hidden; opacity: 0; }
& .pgs-conv-file-button { display: inline-flex; align-items: center; gap: 0.5rem; min-height: 3rem; padding: 0.75rem 1.25rem; border: 1px solid var(--a); border-radius: 0.75rem; font-weight: 600; color: var(--on-night); cursor: pointer; }
& .pgs-conv-file-input:focus-visible + .pgs-conv-file-button { outline: 2px solid var(--a); outline-offset: 3px; }
& .pgs-conv-file-input:disabled + .pgs-conv-file-button { opacity: 0.6; cursor: progress; }
& .pgs-conv-preview { display: flex; align-items: center; gap: 1rem; width: 100%; min-width: 0; }
& .pgs-conv-preview img { flex: none; width: 5rem; height: 6.25rem; object-fit: cover; border-radius: 0.5rem; }
& .pgs-conv-preview > div { min-width: 0; }
& .pgs-conv-filename { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
& .pgs-conv-textbutton { appearance: none; min-height: 2.75rem; margin-right: 1.25rem; padding: 0; border: 0; background: none; font: 600 0.9375rem/1.2 var(--sans); color: var(--on-night); text-decoration: underline; text-underline-offset: 0.3em; cursor: pointer; }
& .pgs-conv-form .pgs-consent label { min-height: 2.75rem; font-size: 0.9375rem; color: var(--on-night); }
& .pgs-conv-form .pgs-consent input { width: 1.375rem; height: 1.375rem; accent-color: var(--spark); }
& .pgs-conv-form .pgs-consent a { color: var(--on-night); }
& .pgs-conv-errors { padding: 1rem 1.25rem; border: 1px solid var(--copihue); border-radius: 0.75rem; }
& .pgs-conv-errors p { margin: 0 0 0.25rem; font-weight: 600; }
& .pgs-conv-errors ul { margin: 0; padding-left: 1.25rem; }
& .pgs-conv-errors a { display: inline-block; padding: 0.35rem 0; color: var(--on-night); }
& .pgs-conv-form .pgs-btn { align-self: stretch; margin-top: 0; min-height: 3.5rem; font-size: 1.0625rem; }
@media (min-width: 640px) { & .pgs-conv-form .pgs-btn { align-self: flex-start; min-width: 16rem; } }
& .pgs-conv-sent { display: flex; flex-direction: column; align-items: flex-start; gap: 1rem; }
& .pgs-conv-sent h3 { margin: 0; font-size: 1.5rem; font-weight: 600; line-height: 1.25; }
& .pgs-conv-sent p { margin: 0; max-width: 56ch; }
& .pgs-conv-folio { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; width: 100%; padding: 1rem 1.25rem; border: 1px dashed var(--a); border-radius: 0.75rem; }
& .pgs-conv-folio strong { display: block; font-size: 1.5rem; letter-spacing: 0.04em; font-variant-numeric: tabular-nums; }
`;

export const PAGEANT_CONVOCATORIA_STYLES = withFontAdjust(
  `
/* Sin peso: cualquier estilo o paleta que defina estas variables manda. */
:where(&) {
  --spark: var(--a); --on-accent: var(--ink);
  --conv-top: 3.75rem; --conv-gutter: clamp(1.15rem, 5vw, 2.5rem);
  --ivory: #f8f5ef; --ivory-ink: #151329; --ivory-dim: #4b4763;
  --conv-field: rgba(var(--night-rgb), 0.6);
}
/* «Festival» sin colores propios: noche, superficie, lavanda y coral de la convocatoria (contraste AA comprobado). */
&[data-look='festival']:not([data-palette]) {
  --night: #090918; --night-2: #17152e; --night-3: #221f45;
  --night-rgb: 9, 9, 24; --panel-rgb: 23, 21, 46; --panel-2-rgb: 34, 31, 69; --panel-3-rgb: 29, 26, 58;
  --glow-rgb: 122, 96, 200; --glow-2-rgb: 120, 110, 210; --glow-3-rgb: 255, 141, 98;
  --on-night: #f7f5ff; --on-night-dim: #c9c6dd; --line-night: rgba(198, 174, 245, 0.2);
  --a: #c6aef5; --a-bright: #ded0fb; --a-mid: #9a7fd8; --a-deep: #5a41a6;
  --ink: #100d20; --spark: #ff8d62; --on-accent: #100d20;
}
& { --gutter: var(--conv-gutter); line-height: 1.5; }
& [id] { scroll-margin-top: var(--conv-top); }
& :focus:not(:focus-visible) { outline: none; }

/* ── Barra superior y menú ── */
& .pgs-top { padding: 0.5rem max(var(--conv-gutter), calc((100vw - 78rem) / 2 + var(--conv-gutter))); gap: 0.75rem; }
& .pgs-top.is-solid { padding-top: 0.5rem; padding-bottom: 0.5rem; background: rgba(var(--night-rgb), 0.95); backdrop-filter: none; -webkit-backdrop-filter: none; }
& .pgs-top-space { height: var(--conv-top); }
& .pgs-skip { display: inline-flex; align-items: center; min-height: 2.75rem; }
& .pgs-brand { min-height: 2.75rem; gap: 0.5rem; }
& .pgs-brand-mark, & .pgs-brand-mark.is-logo { width: 2.25rem; height: 2.25rem; }
& .pgs-brand-name { font-size: 0.875rem; }
& .pgs-nav { gap: 1.75rem; }
& .pgs-nav a { display: inline-flex; align-items: center; min-height: 2.75rem; font-size: 0.9375rem; letter-spacing: 0; text-transform: none; }
& .pgs-nav a::after { bottom: 0.45rem; }
& .pgs-top .pgs-btn.is-small { min-height: 2.75rem; padding: 0.5rem 1.1rem; font-size: 0.875rem; }
@media (max-width: 480px) { & .pgs-top .pgs-brand-name { display: block; } }
@media (min-width: 390px) and (max-width: 480px) { & .pgs-brand-lead { display: inline; } }
@media (max-width: 359px) { & .pgs-top .pgs-brand-name { display: none; } }
& .pgs-menu { justify-content: flex-start; padding: calc(var(--conv-top) + 1rem) var(--conv-gutter) 2rem; background: var(--night); }
& .pgs-menu ol { gap: 0; }
& .pgs-menu li { opacity: 1; transform: none; animation: none; }
& .pgs-menu ol a { min-height: 3.25rem; align-items: center; padding: 0.5rem 0; font-size: 1.25rem; font-weight: 600; letter-spacing: -0.01em; }
& .pgs-menu-foot { gap: 0; margin-top: 1.5rem; }
& .pgs-menu-foot a, & .pgs-menu-foot button { display: inline-flex; align-items: center; gap: 0.6rem; min-height: 2.75rem; }
& .pgs-menu-foot button { appearance: none; border: 0; padding: 0; background: none; color: var(--on-night); font: 600 0.95rem/1.4 var(--sans); cursor: pointer; }

/* ── Botones ── */
& .pgs-btn { letter-spacing: 0; text-transform: none; font-size: 1rem; }
& .pgs-btn.is-gold, & a.pgs-btn.is-gold { color: var(--on-accent); }

/* ── Secciones ── */
& .pgs-conv-wrap { width: 100%; max-width: 78rem; margin: 0 auto; padding: 0 var(--conv-gutter); }
& .pgs-conv-narrow { max-width: 42rem; }
/* Dos columnas en el escritorio: título (o relato) a la izquierda y el resto a la derecha. */
@media (min-width: 900px) {
  & .pgs-conv-split { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); align-items: start; gap: 4rem; }
  & .pgs-conv-split.is-story { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); align-items: center; }
  & .pgs-conv-split.is-story .pgs-conv-pull { margin: 0; font-size: clamp(2rem, 2.8vw, 2.75rem); }
}
& .pgs-conv-section, & .pgs-section { position: relative; padding: clamp(2.5rem, 12vw, 3.5rem) 0; }
& .pgs-conv-section.is-compact, & .pgs-section.is-compact { padding: 2rem 0; }
& .pgs-conv-section.is-airy, & .pgs-section.is-airy { padding: 4rem 0; }
& .pgs-wrap { max-width: 78rem; }
/* El marfil: una sola franja clara para los requisitos (o la sección que la organización pida en claro). */
& .pgs-conv-ivory {
  --on-night: var(--ivory-ink); --on-night-dim: var(--ivory-dim); --line-night: rgba(21, 19, 41, 0.14);
  --a: var(--a-deep); --conv-field: #ffffff;
  background: var(--ivory); color: var(--ivory-ink);
}
@media (min-width: 900px) {
  & .pgs-conv-section, & .pgs-section { padding: clamp(4rem, 6vw, 6rem) 0; }
  & .pgs-conv-section.is-compact, & .pgs-section.is-compact { padding: 3rem 0; }
  & .pgs-conv-section.is-airy, & .pgs-section.is-airy { padding: 7rem 0; }
}

/* ── Textos ── */
& .pgs-conv-kicker { margin: 0 0 0.5rem; font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: var(--a); }
& .pgs-conv-h2 { margin: 0 0 1rem; font-family: var(--display); font-weight: 600; font-size: clamp(1.75rem, 1.2rem + 2.4vw, 3rem); line-height: 1.15; letter-spacing: -0.02em; color: var(--on-night); }
& .pgs-conv-h2.is-long { font-size: clamp(1.6rem, 1.2rem + 1.6vw, 2.5rem); }
& .pgs-conv-h2.is-xlong { font-size: clamp(1.4rem, 1.1rem + 1.2vw, 2rem); }
& .pgs-conv-h2 em { color: var(--a); }
& .pgs-conv-h3 { margin: 0 0 0.75rem; font-size: 1.0625rem; font-weight: 600; line-height: 1.35; color: var(--on-night); }
& .pgs-conv-lead { margin: 0; max-width: 34ch; font-size: 1.125rem; }
& .pgs-conv-note { margin: 1rem 0 0; max-width: 60ch; font-size: 0.9375rem; color: var(--on-night-dim); }
& .pgs-conv-meta { display: flex; flex-wrap: wrap; gap: 0.25rem 1.5rem; margin: 0 0 0.5rem; color: var(--on-night-dim); }
& .pgs-conv-meta > span { display: inline-flex; align-items: center; gap: 0.5rem; }
& .pgs-conv-contacts { display: flex; flex-wrap: wrap; gap: 0 1.5rem; margin: 0.5rem 0 0; }
& .pgs-conv-link { display: inline-flex; align-items: center; gap: 0.5rem; min-height: 2.75rem; color: var(--on-night); font-size: 0.9375rem; font-weight: 500; text-decoration: underline; text-decoration-color: var(--a); text-decoration-thickness: 1px; text-underline-offset: 0.3em; }
& .pgs-conv-checks { margin: 0; padding: 0; list-style: none; display: grid; gap: 0.75rem; }
& .pgs-conv-checks li { display: flex; align-items: flex-start; gap: 0.75rem; }
& .pgs-conv-checks small { display: block; font-size: 0.875rem; color: var(--on-night-dim); }
& .pgs-conv-check { flex: none; width: 1.25rem; height: 1.25rem; margin-top: 0.125rem; color: var(--a); }

/* ── Portada ── */
& .pgs-conv-cover { position: relative; padding-top: var(--conv-top); background: radial-gradient(110% 55% at 100% 0%, rgba(var(--glow-rgb), 0.3), transparent 70%), radial-gradient(90% 40% at 0% 100%, rgba(var(--glow-3-rgb), 0.1), transparent 70%), var(--night); }
& .pgs-conv-cover-grid { display: grid; grid-template-columns: minmax(0, 1fr); max-width: 78rem; margin: 0 auto; }
& .pgs-conv-cover-copy { position: relative; display: flex; flex-direction: column; align-items: flex-start; min-width: 0; padding: 1.25rem var(--conv-gutter) 1.5rem; }
/* En el teléfono el símbolo ya está en la barra: la portada tipográfica no lo repite. */
& .pgs-conv-signature { display: none; }
& .pgs-conv-photo { position: relative; height: clamp(11rem, calc(100svh - 34rem), 24rem); overflow: hidden; }
& .pgs-conv-photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
& .pgs-conv-photo::after { content: ''; position: absolute; inset: auto 0 0; height: 45%; background: linear-gradient(180deg, rgba(var(--night-rgb), 0), var(--night)); }
& .pgs-conv-cover.has-photo .pgs-conv-cover-copy { margin-top: -1.5rem; padding-top: 0; }
& .pgs-conv-status { display: flex; flex-wrap: wrap; align-items: center; gap: 0 0.5rem; margin: 0 0 0.5rem; font-size: 0.875rem; font-weight: 600; color: var(--a); }
& .pgs-conv-status > :nth-child(n + 3)::before { content: '·'; margin-right: 0.5rem; color: var(--on-night-dim); }
& .pgs-conv-dot { width: 0.5rem; height: 0.5rem; border-radius: 999px; background: var(--on-night-dim); }
& .pgs-conv-dot.is-open { background: var(--spark); }
& .pgs-conv-status-link { display: inline-block; padding: 0.7rem 0; color: var(--on-night); text-underline-offset: 0.25em; }
& .pgs-conv-title { width: 100%; margin: 0; font-family: var(--display); font-weight: 700; line-height: 1; text-transform: uppercase; color: var(--on-night); }
& .pgs-conv-title, & .pgs-conv-title * { overflow-wrap: normal; }
& .pgs-conv-title-lead { display: block; font-size: 1.25rem; font-weight: 500; letter-spacing: 0.24em; }
& .pgs-conv-title-main { display: block; max-width: 100%; white-space: nowrap; font-size: clamp(2.75rem, 16vw, 4rem); letter-spacing: -0.035em; }
& .pgs-conv-title-year { display: block; font-size: clamp(2rem, 11vw, 2.75rem); letter-spacing: -0.02em; color: var(--a); }
& .pgs-conv-question { margin: 0.75rem 0 0; max-width: 24ch; font-family: var(--display); font-size: clamp(1.25rem, 5.4vw, 1.5rem); font-weight: 600; line-height: 1.3; letter-spacing: -0.01em; }
& .pgs-conv-tagline { margin: 0.5rem 0 0; max-width: 36ch; color: var(--on-night-dim); }
& .pgs-conv-summary { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; margin: 0.75rem 0 0; padding: 0; list-style: none; font-size: 0.9375rem; font-weight: 500; }
& .pgs-conv-summary li { display: inline-flex; align-items: center; gap: 0.5rem; }
& .pgs-conv-summary li::before { content: ''; flex: none; width: 0.375rem; height: 0.375rem; border-radius: 999px; background: var(--a); }
& .pgs-conv-actions { display: flex; flex-direction: column; align-items: stretch; gap: 0.25rem; width: 100%; margin-top: 1rem; }
& .pgs-conv-actions .pgs-btn { width: 100%; min-height: 3.25rem; font-size: 1.0625rem; }
& .pgs-conv-actions .pgs-conv-link { align-self: center; }
& .pgs-conv-help { align-self: center; margin: 0; font-size: 0.875rem; text-align: center; color: var(--on-night-dim); }
& .pgs-conv-wave { display: block; width: 100%; height: 2.5rem; }
@media (min-width: 900px) {
  & .pgs-conv-cover { padding-top: calc(var(--conv-top) + 2rem); }
  & .pgs-conv-cover-grid { grid-template-columns: minmax(0, 11fr) minmax(0, 9fr); align-items: center; gap: 3rem; padding: 0 var(--conv-gutter); min-height: min(42rem, calc(100svh - var(--conv-top) - 6rem)); }
  & .pgs-conv-cover-copy { grid-column: 1; grid-row: 1; padding: 0 0 1rem; }
  & .pgs-conv-photo, & .pgs-conv-signature { grid-column: 2; grid-row: 1; }
  & .pgs-conv-photo { height: clamp(26rem, calc(100svh - var(--conv-top) - 8rem), 40rem); border-radius: 1.25rem; }
  & .pgs-conv-photo::after { display: none; }
  & .pgs-conv-cover.has-photo .pgs-conv-cover-copy { margin-top: 0; padding-top: 0; }
  & .pgs-conv-signature { display: grid; place-items: center; justify-self: center; width: 100%; max-width: 27rem; aspect-ratio: 1; color: var(--a); }
  & .pgs-conv-signature img, & .pgs-conv-signature svg { width: 82%; height: 82%; object-fit: contain; }
  /* La firma grande ya muestra el símbolo: arriba de la portada la barra no lo repite. */
  &:has(.pgs-conv-signature) .pgs-top:not(.is-solid) .pgs-brand-mark { display: none; }
  & .pgs-conv-title-lead { font-size: 1.75rem; }
  & .pgs-conv-title-main { font-size: clamp(4.75rem, 7.4vw, 7rem); }
  & .pgs-conv-title-year { font-size: clamp(3rem, 4.8vw, 4.5rem); }
  & .pgs-conv-question { margin-top: 1.25rem; font-size: clamp(1.5rem, 2vw, 1.875rem); }
  & .pgs-conv-actions { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.5rem; }
  & .pgs-conv-actions .pgs-btn { width: auto; min-width: 15rem; }
  & .pgs-conv-help { align-self: flex-start; text-align: left; margin-top: 0.25rem; }
}

/* ── ¿Puedo postular? ── */
& .pgs-conv-reqs { display: grid; gap: 2rem; }
& .pgs-conv-reqs .pgs-conv-h2 { margin-bottom: 0.75rem; }
& .pgs-conv-prep { display: grid; gap: 0.75rem; margin: 0; }
& .pgs-conv-prep dt { font-weight: 600; }
& .pgs-conv-prep dd { margin: 0; font-size: 0.9375rem; color: var(--on-night-dim); }
@media (min-width: 900px) { & .pgs-conv-reqs { grid-template-columns: minmax(0, 5fr) minmax(0, 4fr) minmax(0, 4fr); gap: 3rem; } }

/* ── Proceso ── */
& .pgs-conv-steps { display: grid; gap: 1.5rem; margin: 1.5rem 0 0; padding: 0; list-style: none; }
& .pgs-conv-steps li { position: relative; min-height: 2.5rem; padding-left: 3.5rem; }
& .pgs-conv-steps li p { margin: 0; max-width: 40ch; color: var(--on-night-dim); }
& .pgs-conv-steps .pgs-conv-h3 { margin-bottom: 0.25rem; padding-top: 0.5rem; }
& .pgs-conv-step-num { position: absolute; left: 0; top: 0; display: grid; place-items: center; width: 2.5rem; height: 2.5rem; border: 1px solid color-mix(in srgb, var(--a) 60%, transparent); border-radius: 999px; font-weight: 600; color: var(--a); }
& .pgs-conv-steps li:not(:last-child)::after { content: ''; position: absolute; left: 1.25rem; top: 2.75rem; bottom: -1.25rem; width: 1px; background: var(--line-night); }
& .pgs-conv-benefits { margin-top: 2rem; }
@media (min-width: 900px) {
  & .pgs-conv-steps { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2.5rem; }
  & .pgs-conv-steps li { padding-left: 0; padding-top: 3.25rem; }
  & .pgs-conv-steps li:not(:last-child)::after { left: 3.25rem; right: -2.25rem; top: 1.25rem; bottom: auto; width: auto; height: 1px; }
}

/* ── El certamen y su dirección ── */
& .pgs-conv-prose p { max-width: 62ch; margin: 0 0 1rem; font-size: 1.0625rem; line-height: 1.6; }
/* La letra es la del estilo (--serif): en «Festival», Poppins sin cursiva. */
& .pgs-conv-pull { max-width: 22ch; margin: 1.25rem 0 0; font-family: var(--serif); font-size: clamp(1.5rem, 6vw, 2rem); font-style: italic; line-height: 1.3; color: var(--a); }
&[data-look='festival'] .pgs-conv-pull { font-style: normal; font-weight: 500; letter-spacing: -0.01em; }
& .pgs-conv-director-grid { display: grid; gap: 1.5rem; }
& .pgs-conv-director-photo { display: block; width: 100%; max-width: 18rem; aspect-ratio: 4 / 5; object-fit: cover; object-position: 50% 20%; border-radius: 1rem; }
& .pgs-conv-director-photo.pgs-monogram { display: grid; position: relative; }
& .pgs-conv-director-name { margin: 0; font-size: 1.25rem; font-weight: 600; }
& .pgs-conv-director-role { margin: 0.25rem 0 0; font-size: 0.9375rem; color: var(--a); }
& .pgs-conv-director-bio { max-width: 60ch; margin: 0.75rem 0 0; color: var(--on-night-dim); }
& .pgs-conv-director .pgs-conv-checks { margin-top: 1rem; }
& .pgs-conv-director .pgs-conv-link { margin-top: 0.75rem; }
@media (min-width: 900px) { & .pgs-conv-director-grid { grid-template-columns: minmax(0, 18rem) minmax(0, 1fr); align-items: center; gap: 3rem; } }

/* ── Inscripción ── */
& .pgs-conv-apply {
  --ink: var(--on-night); --ink-soft: var(--on-night-dim); --paper: var(--night-2); --line-paper: var(--line-night);
  --a-deep: var(--a); --copihue: #ff9db0;
  background: var(--night-2);
}
& .pgs-conv-apply.pgs-conv-section { padding-top: 2rem; }
& .pgs-conv-apply.pgs-conv-ivory { --copihue: #a3173a; background: var(--ivory); }
& .pgs-conv-apply:not(.pgs-conv-ivory) { color-scheme: dark; }
& .pgs-conv-apply-grid { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-areas: 'head' 'form' 'aside'; gap: 1.5rem; }
& .pgs-conv-apply-head { grid-area: head; }
& .pgs-conv-apply-head .pgs-conv-h2 { margin-bottom: 0.5rem; }
& .pgs-conv-apply-reqs { margin: 0; font-size: 0.9375rem; color: var(--on-night-dim); }
& .pgs-conv-apply-form { grid-area: form; min-width: 0; }
& .pgs-conv-aside { grid-area: aside; align-self: start; font-size: 0.9375rem; color: var(--on-night-dim); }
& .pgs-conv-aside p { margin: 0 0 0.5rem; max-width: 48ch; }
& .pgs-conv-aside .pgs-conv-h3 { margin: 1.5rem 0 0.25rem; }
& .pgs-conv-aside .pgs-conv-h3:first-child { margin-top: 0; }
@media (min-width: 1000px) {
  & .pgs-conv-apply.pgs-conv-section { padding-top: 4rem; }
  & .pgs-conv-apply-grid { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); grid-template-areas: 'head form' 'aside form'; grid-template-rows: auto 1fr; column-gap: 4rem; }
  & .pgs-conv-aside { position: sticky; top: calc(var(--conv-top) + 1.5rem); }
}

${FORM_RULES}
/* ── Preguntas ── */
& .pgs-conv-faq-list { border-top: 1px solid var(--line-night); }
& .pgs-conv-faq-list details { border-bottom: 1px solid var(--line-night); }
& .pgs-conv-faq-list summary { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 3.5rem; padding: 0.75rem 0; list-style: none; font-size: 1.0625rem; font-weight: 500; cursor: pointer; }
& .pgs-conv-faq-list summary::-webkit-details-marker { display: none; }
& .pgs-conv-faq-icon { flex: none; width: 1.25rem; height: 1.25rem; color: var(--a); transition: transform 180ms ease; }
& .pgs-conv-faq-list details[open] .pgs-conv-faq-icon { transform: rotate(45deg); }
& .pgs-conv-faq-list details p { max-width: 62ch; margin: 0 0 1rem; color: var(--on-night-dim); }

/* ── Festival y gala ── */
& .pgs-conv-festival { background: var(--night-2); }
& .pgs-conv-festival.pgs-conv-ivory { background: var(--ivory); }
& .pgs-conv-gala + .pgs-conv-host { margin-top: 2.5rem; padding-top: 2rem; border-top: 1px solid var(--line-night); }
& .pgs-conv-host-name { margin-bottom: 0.5rem; font-size: clamp(1.35rem, 5vw, 1.875rem); }

/* ── Cierre ── */
& .pgs-conv-footer { position: relative; padding: 3rem 0 4.5rem; border-top: 1px solid var(--line-night); background: var(--night); }
& .pgs-conv-closing { display: flex; flex-direction: column; align-items: flex-start; gap: 1rem; }
& .pgs-conv-closing .pgs-btn { min-width: 14rem; }
& .pgs-conv-footer-logo { width: auto; height: auto; max-width: min(100%, 14rem); max-height: 9rem; }
& .pgs-conv-closing-line { max-width: 24ch; margin: 0; font-family: var(--display); font-size: clamp(1.35rem, 5.5vw, 2rem); font-weight: 600; line-height: 1.25; }
& .pgs-conv-footer-grid { display: grid; gap: 1.5rem; margin-top: 2.5rem; padding-top: 2rem; border-top: 1px solid var(--line-night); }
& .pgs-conv-footer-contact { display: flex; flex-direction: column; align-items: flex-start; }
& .pgs-conv-footer-nav { display: flex; flex-wrap: wrap; align-content: flex-start; gap: 0 1.5rem; }
& .pgs-conv-footer-nav a, & .pgs-conv-footer-nav button { display: inline-flex; align-items: center; min-height: 2.75rem; font-size: 0.9375rem; color: var(--on-night); text-decoration: none; }
& .pgs-conv-footer-nav button { appearance: none; padding: 0; border: 0; background: none; font-family: var(--sans); cursor: pointer; }
& .pgs-conv-footer .pgs-partners { max-width: none; margin-top: 2rem; padding-left: 0; padding-right: 0; }
& .pgs-conv-legal { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 2rem; margin-top: 2rem; font-size: 0.8125rem; color: var(--on-night-dim); }
& .pgs-conv-legal p { display: flex; align-items: center; min-height: 2.75rem; margin: 0; }
& .pgs-conv-legal a { display: inline-flex; align-items: center; min-height: 2.75rem; color: inherit; }
@media (min-width: 900px) { & .pgs-conv-footer-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 3rem; } }
/* La firma de Aether va en el pie, no flotando sobre el formulario. */
& ~ .aether-platform-badge { position: relative; right: auto; bottom: auto; width: fit-content; min-height: 2.75rem; margin: -4.25rem auto 1rem; padding-inline: 1rem; border-color: transparent !important; background: transparent !important; box-shadow: none; opacity: 1; color: rgba(247, 245, 255, 0.72) !important; backdrop-filter: none; }
`.replaceAll('&', SCOPE)
);

/** El mismo formulario fuera de la página de convocatoria, sobre el fondo oscuro de la inscripción. */
export const CONVOCATORIA_FORM_STYLES = withFontAdjust(
  `
.pgs .cand-conv { --conv-field: rgba(var(--night-rgb), 0.6); --spark: var(--a); --copihue: #ff9db0; --a-deep: var(--a); --line-paper: var(--line-night); max-width: 40rem; margin: clamp(2.5rem, 7vw, 4.5rem) auto 0; scroll-margin-top: 6rem; color: var(--on-night); color-scheme: dark; }
.pgs .cand-conv .pgs-h2 { margin: 0 0 0.5rem; }
.pgs .cand-conv .pgs-conv-apply-reqs { margin: 0 0 1.75rem; color: var(--on-night-dim); }
.pgs .cand-conv .pgs-conv-help { margin: 1.75rem 0 0; color: var(--on-night-dim); }
.pgs .cand-conv [id] { scroll-margin-top: 6rem; }
${FORM_RULES}`.replaceAll('&', '.pgs .cand-conv')
);
