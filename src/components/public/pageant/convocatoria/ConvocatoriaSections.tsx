import type { ReactNode } from 'react';
import {
  closingLine,
  CONVOCATORIA_STATE_LABELS,
  conditionList,
  convocatoriaFaq,
  convocatoriaQuestion,
  convocatoriaSteps,
  coverHelp,
  deadlineMessage,
  eligibilitySentence,
  helpMessage,
  isAlreadySaid,
  PAGEANT_COVER_FOCUS_INFO,
  preparationList,
  requirementSummary,
  storyHeading,
  type PageantCoverFocus,
} from '@/lib/events/pageant-convocatoria';
import { APPLY_QUESTION, directorCopy, headingSize, initials, splitDescription, whatsappMessageUrl, type PageantView } from '@/lib/events/pageant-site';
import { overrideOr, type PageantSectionId, type ResolvedSectionSettings } from '@/lib/events/pageant-layout';
import { pageantNamedItem, type PageantRegion } from '@/lib/events/pageant-site-design';
import type { PageantNativeTextField } from '@/lib/events/pageant-native-text';
import type { PublicPageantSite } from '@/modules/projects/services/public-site.service';
import { CandidateApplicationForm } from '../CandidateApplicationForm';
import { StarMark } from '../FestivalStage';
import { FitText } from '../FitText';
import { Arrow, Calendar, Check, Crown, Instagram, Mail, Pin, Plus, Ticket, Whatsapp } from '../icons';
import { FooterPartnersBand, HeadingText } from '../parts';

/**
 * Secciones de la página de convocatoria (`options.focus = 'convocatoria'`):
 * portada con los requisitos, proceso en tres pasos, el certamen y su
 * directora, el formulario, las preguntas, el festival y el cierre. Usan los
 * mismos datos y ajustes por sección que el resto del micrositio; los textos
 * automáticos salen de `pageant-convocatoria.ts`. Sin animaciones al bajar: el
 * destino de cada enlace se ve apenas se llega.
 */

export interface ConvocatoriaContext {
  site: PublicPageantSite;
  view: PageantView;
  conf: (id: PageantSectionId) => ResolvedSectionSettings;
  editKey: (id: PageantSectionId) => { 'data-edit-key'?: string };
  overlays: Partial<Record<PageantRegion, ReactNode>>;
  nativeText: (field: PageantNativeTextField, content: ReactNode) => ReactNode;
  /** Lienzo del editor visual: marca los textos editables. */
  isEditing: boolean;
  /** El editor de capas escribe los textos en el lugar (aunque estén vacíos). */
  nativeEditing: boolean;
}

/** Nombre del certamen sin la edición («Miss Temuco»). */
function baseName(view: PageantView): string {
  return [view.title.lead, view.title.main].filter(Boolean).join(' ');
}

/** Comuna del requisito de origen; solo se conoce con la convocatoria abierta. */
const originOf = (site: PublicPageantSite) => site.registration?.requirements.originComuna ?? null;

/** Clases de una sección: el espaciado elegido y, si la persona pidió fondo claro, el marfil. */
function sectionClasses(ctx: ConvocatoriaContext, id: PageantSectionId, extra: string): string {
  const conf = ctx.conf(id);
  const chosen = ctx.site.creative?.sections?.[id]?.tone;
  return ['pgs-conv-section', extra, conf.spacing === 'compact' ? 'is-compact' : conf.spacing === 'airy' ? 'is-airy' : '', chosen === 'paper' || chosen === 'soft' ? 'pgs-conv-ivory' : '']
    .filter(Boolean)
    .join(' ');
}

function Eyebrow({ ctx, id, text }: { ctx: ConvocatoriaContext; id: PageantSectionId; text: string }) {
  const shown = overrideOr(ctx.conf(id).kicker, text);
  if (!shown) return null;
  return <p className="pgs-conv-kicker">{ctx.isEditing ? <span data-edit-field="kicker">{shown}</span> : shown}</p>;
}

function Title({ ctx, id, lead, accent, titleId, item }: { ctx: ConvocatoriaContext; id: PageantSectionId; lead: string; accent: string; titleId: string; item?: string }) {
  const conf = ctx.conf(id);
  const parts = { lead: overrideOr(conf.title, lead), accent: overrideOr(conf.titleAccent, accent) };
  if (!parts.lead && !parts.accent) return null;
  return (
    <h2 id={titleId} tabIndex={-1} data-focus-target="" data-pageant-item={item} className={`pgs-conv-h2 ${headingSize([parts.lead, parts.accent].filter(Boolean).join(' '))}`.trim()}>
      <HeadingText lead={parts.lead} accent={parts.accent} editable={ctx.isEditing} />
    </h2>
  );
}

function ExternalLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

// ── Portada ──────────────────────────────────────────────────────────────────

export function ConvocatoriaCover({
  ctx,
  cover,
  logoSymbol,
  festival,
  taglineEditable,
}: {
  ctx: ConvocatoriaContext;
  /** Foto de campaña elegida para la portada (`null` = portada tipográfica con el símbolo). */
  cover: { url: string; focus: PageantCoverFocus } | null;
  logoSymbol: string | null;
  festival: boolean;
  taglineEditable: boolean;
}) {
  const { site, view } = ctx;
  const requirements = site.registration?.requirements ?? null;
  const comuna = originOf(site);
  const state = view.call.state;
  const conf = ctx.conf('inicio');
  // El estado lo dice siempre el servidor; un encabezado propio se suma sobre el nombre, sin reemplazarlo.
  const status = CONVOCATORIA_STATE_LABELS[state];
  const kicker = conf.kicker && conf.kicker !== status ? conf.kicker : null;
  const automatic = state === 'open' || state === 'soon' ? convocatoriaQuestion(comuna) : state === 'closed' ? 'La convocatoria ya no recibe postulaciones.' : '';
  const question = overrideOr(conf.title, automatic);
  const { title } = view;
  const whatsapp = site.whatsapp?.href ?? null;
  return (
    <section id="inicio" className={`pgs-conv-cover${cover ? ' has-photo' : ''}`} aria-labelledby="pgs-title" {...ctx.editKey('inicio')}>
      <div className="pgs-conv-cover-grid">
        {cover ? (
          <div className="pgs-conv-photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img data-pageant-item="inicio.cover-photo" src={cover.url} alt="" fetchPriority="high" style={{ objectPosition: PAGEANT_COVER_FOCUS_INFO[cover.focus].position }} />
          </div>
        ) : (
          <div className="pgs-conv-signature" aria-hidden="true">
            {logoSymbol ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoSymbol} alt="" />
            ) : festival ? (
              <StarMark />
            ) : (
              <Crown />
            )}
          </div>
        )}
        <div className="pgs-conv-cover-copy">
          <p data-pageant-item="inicio.status" className="pgs-conv-status">
            <span className={`pgs-conv-dot is-${state}`} aria-hidden="true" />
            <span>{status}</span>
            {state === 'open' && view.call.deadline && <span>Hasta el {view.call.deadline}</span>}
            {state === 'open' && !view.call.deadline && whatsapp && (
              <ExternalLink className="pgs-conv-status-link" href={whatsappMessageUrl(whatsapp, deadlineMessage(site.name))}>
                Consultar plazo
              </ExternalLink>
            )}
            {state === 'soon' && site.registrationNotice?.opensAtLabel && <span>Abren el {site.registrationNotice.opensAtLabel}</span>}
          </p>
          {kicker && (
            <p data-pageant-item="inicio.kicker" className="pgs-conv-kicker">
              {ctx.isEditing ? <span data-edit-field="kicker">{kicker}</span> : kicker}
            </p>
          )}
          <h1 id="pgs-title" className="pgs-conv-title">
            {title.lead && (
              <>
                <span data-pageant-item="inicio.title-lead" className="pgs-conv-title-lead">
                  {title.lead}
                </span>{' '}
              </>
            )}
            <FitText data-pageant-item="inicio.title" className="pgs-conv-title-main">
              {title.main}
            </FitText>
            {title.edition && (
              <>
                {' '}
                <span data-pageant-item="inicio.edition" className="pgs-conv-title-year">
                  {title.edition}
                </span>
              </>
            )}
          </h1>
          {question && (
            <p data-pageant-item="inicio.heading" className="pgs-conv-question">
              {ctx.isEditing ? <span data-edit-field="title">{question}</span> : question}
            </p>
          )}
          {(site.tagline || taglineEditable) && (
            <p data-pageant-item="inicio.tagline" className="pgs-conv-tagline">
              {taglineEditable ? <span data-edit-field="tagline">{site.tagline}</span> : ctx.nativeText('publicTagline', site.tagline)}
            </p>
          )}
          {requirements && (
            <ul className="pgs-conv-summary" aria-label="Requisitos">
              {requirementSummary(requirements).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          <div className="pgs-conv-actions">
            {site.registration ? (
              <a className="pgs-btn is-gold" href="#postula">
                <span>Quiero postular</span>
                <Arrow className="pgs-btn-icon" />
              </a>
            ) : (
              whatsapp && (
                <ExternalLink className="pgs-btn is-gold" href={whatsappMessageUrl(whatsapp, helpMessage(site.name))}>
                  <Whatsapp className="pgs-btn-icon is-lead" />
                  <span>Escríbenos por WhatsApp</span>
                </ExternalLink>
              )
            )}
            {requirements ? (
              <a className="pgs-conv-link" href="#requisitos">
                Ver requisitos y proceso
              </a>
            ) : (
              state === 'finished' && site.results && site.results.length > 0 && (
                <a className="pgs-conv-link" href="#resultados">
                  Ver resultados
                </a>
              )
            )}
          </div>
          {requirements && <p className="pgs-conv-help">{coverHelp(requirements)}</p>}
        </div>
      </div>
      {/* Luz que separa la portada de los requisitos. Fija y decorativa. */}
      <svg className="pgs-conv-wave" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 40 C 200 10, 380 62, 600 36 S 1000 6, 1200 30" fill="none" stroke="var(--a)" strokeWidth="1.5" opacity="0.5" />
        <path d="M0 48 C 260 22, 420 66, 660 44 S 1040 20, 1200 42" fill="none" stroke="var(--spark)" strokeWidth="1" opacity="0.35" />
      </svg>
      {ctx.overlays.inicio}
    </section>
  );
}

/** «¿Puedo postular?»: las condiciones publicadas y lo que hay que tener a mano. */
export function ConvocatoriaRequirements({ ctx }: { ctx: ConvocatoriaContext }) {
  const requirements = ctx.site.registration?.requirements;
  if (!requirements) return null;
  return (
    <section id="requisitos" className="pgs-conv-section pgs-conv-ivory" aria-labelledby="pgs-conv-req-title" {...ctx.editKey('inicio')}>
      <div className="pgs-conv-wrap pgs-conv-reqs">
        <div>
          <h2 id="pgs-conv-req-title" tabIndex={-1} data-focus-target="" className="pgs-conv-h2">
            ¿Puedo postular?
          </h2>
          <p className="pgs-conv-lead">{eligibilitySentence(requirements)}</p>
        </div>
        <div>
          <h3 className="pgs-conv-h3">Las condiciones</h3>
          <ul className="pgs-conv-checks">
            {conditionList(requirements).map((item) => (
              <li key={item.title}>
                <Check className="pgs-conv-check" />
                <span>
                  {item.title}
                  {item.detail && <small>{item.detail}</small>}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="pgs-conv-h3">Ten a mano</h3>
          <dl className="pgs-conv-prep">
            {preparationList(requirements).map((item) => (
              <div key={item.title}>
                <dt>{item.title}</dt>
                {item.detail && <dd>{item.detail}</dd>}
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

// ── Proceso ──────────────────────────────────────────────────────────────────

export function ConvocatoriaProcess({ ctx }: { ctx: ConvocatoriaContext }) {
  const registration = ctx.site.registration;
  if (!registration) return null;
  return (
    <section id="proceso" className={sectionClasses(ctx, 'camino', 'pgs-conv-process')} aria-labelledby="pgs-conv-process-title" {...ctx.editKey('camino')}>
      {ctx.overlays.camino}
      <div className="pgs-conv-wrap">
        <Eyebrow ctx={ctx} id="camino" text="Cómo funciona" />
        <Title ctx={ctx} id="camino" lead="Así es" accent="el proceso" titleId="pgs-conv-process-title" item="heading.journey-title" />
        <ol className="pgs-conv-steps">
          {convocatoriaSteps(registration.requirements).map((step, index) => (
            <li key={step.title}>
              <span className="pgs-conv-step-num" aria-hidden="true">
                {index + 1}
              </span>
              <h3 className="pgs-conv-h3">{step.title}</h3>
              <p>{step.detail}</p>
            </li>
          ))}
        </ol>
        {registration.maxCandidates ? <p className="pgs-conv-note">La organización escogerá {registration.maxCandidates} candidatas.</p> : null}
        {registration.benefits.length > 0 && (
          <div className="pgs-conv-benefits">
            <h3 className="pgs-conv-h3">Qué incluye tu inscripción</h3>
            <ul className="pgs-conv-checks">
              {registration.benefits.map((benefit) => (
                <li key={benefit}>
                  <Check className="pgs-conv-check" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
            {registration.classesNote && (
              <p className="pgs-conv-note">
                <strong>Lugar y horario de clases:</strong> {registration.classesNote}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

// ── El certamen y su dirección ───────────────────────────────────────────────

export function ConvocatoriaAbout({ ctx }: { ctx: ConvocatoriaContext }) {
  const comuna = originOf(ctx.site);
  const story = storyHeading(comuna, ctx.site.name);
  const paragraphs = splitDescription(ctx.site.description);
  const prose = paragraphs.length > 0 && (
    <div className="pgs-conv-prose" {...(ctx.isEditing && !ctx.nativeEditing ? { 'data-edit-field': 'description' } : {})}>
      {paragraphs.map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
    </div>
  );
  return (
    <section id="certamen" className={sectionClasses(ctx, 'certamen', 'pgs-conv-about')} aria-labelledby="pgs-about-title" {...ctx.editKey('certamen')}>
      {ctx.overlays.certamen}
      {/* En el escritorio, el relato a la izquierda y la pregunta a la derecha. */}
      <div className="pgs-conv-wrap pgs-conv-split is-story">
        <div className="pgs-conv-narrow">
          <Eyebrow ctx={ctx} id="certamen" text="El certamen" />
          <Title ctx={ctx} id="certamen" lead={story.lead} accent={story.accent} titleId="pgs-about-title" item="certamen.about-title" />
          <div data-pageant-item="certamen.description">{ctx.nativeEditing ? ctx.nativeText('publicDescription', prose) : prose}</div>
        </div>
        {comuna && <p className="pgs-conv-pull">¿Qué parte de {comuna} llevarías contigo al escenario?</p>}
      </div>
    </section>
  );
}

export function ConvocatoriaDirector({ ctx, director }: { ctx: ConvocatoriaContext; director: NonNullable<PublicPageantSite['director']> }) {
  const copy = directorCopy(director.title);
  const showRole = ctx.nativeEditing || Boolean(director.role && !isAlreadySaid(director.role, director.bio));
  const highlights = director.highlights.filter((item) => !isAlreadySaid(item, director.bio));
  return (
    <section id="director" className={sectionClasses(ctx, 'director', 'pgs-conv-director')} aria-labelledby="pgs-director-title" {...ctx.editKey('director')}>
      {ctx.overlays.director}
      <div className="pgs-conv-wrap">
        <div className="pgs-conv-director-grid">
          {director.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img data-pageant-item="director.photo" className="pgs-conv-director-photo" src={director.photoUrl} alt={director.name} loading="lazy" decoding="async" />
          ) : (
            <span data-pageant-item="director.photo" className="pgs-conv-director-photo pgs-monogram" role="img" aria-label={director.name}>
              <span>{initials(director.name)}</span>
            </span>
          )}
          <div>
            <Eyebrow ctx={ctx} id="director" text="La dirección" />
            <Title ctx={ctx} id="director" lead={copy.lead} accent={copy.word} titleId="pgs-director-title" item="heading.director-title" />
            <p data-pageant-item="director.name" className="pgs-conv-director-name">
              {ctx.nativeText('directorName', director.name)}
            </p>
            {showRole && (
              <p data-pageant-item="director.role" className="pgs-conv-director-role">
                {ctx.nativeText('directorRole', director.role)}
              </p>
            )}
            {(director.bio || ctx.nativeEditing) && (
              <p data-pageant-item="director.bio" className="pgs-conv-director-bio">
                {ctx.nativeText('directorBio', director.bio)}
              </p>
            )}
            {highlights.length > 0 && (
              <ul className="pgs-conv-checks">
                {highlights.map((item) => (
                  <li key={item}>
                    <Check className="pgs-conv-check" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
            {ctx.site.whatsapp && (
              <ExternalLink className="pgs-conv-link" href={whatsappMessageUrl(ctx.site.whatsapp.href, helpMessage(ctx.site.name))}>
                <Whatsapp className="pgs-inline-icon" />
                Escríbenos por WhatsApp
              </ExternalLink>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

// ── Inscripción ──────────────────────────────────────────────────────────────

export const privacyHrefFor = (token: string | null | undefined) => (token ? `/politica-privacidad?certamen=${encodeURIComponent(token)}` : '/politica-privacidad');

function HelpContacts({ site }: { site: PublicPageantSite }) {
  if (!site.whatsapp && !site.contactEmail) return null;
  return (
    <p className="pgs-conv-contacts">
      {site.whatsapp && (
        <ExternalLink className="pgs-conv-link" href={whatsappMessageUrl(site.whatsapp.href, helpMessage(site.name))}>
          <Whatsapp className="pgs-inline-icon" />
          WhatsApp {site.whatsapp.label}
        </ExternalLink>
      )}
      {site.contactEmail && (
        <a className="pgs-conv-link" href={`mailto:${site.contactEmail}`}>
          <Mail className="pgs-inline-icon" />
          {site.contactEmail}
        </a>
      )}
    </p>
  );
}

export function ConvocatoriaApply({ ctx }: { ctx: ConvocatoriaContext }) {
  const { site } = ctx;
  const registration = site.registration;
  if (!registration) {
    const notice = site.registrationNotice;
    if (!notice) return null;
    return (
      <section id="postula" className={sectionClasses(ctx, 'postula', 'pgs-conv-apply')} aria-labelledby="pgs-apply-title" {...ctx.editKey('postula')}>
        {ctx.overlays.postula}
        <div className="pgs-conv-wrap">
          <div className="pgs-conv-narrow">
            <h2 id="pgs-apply-title" tabIndex={-1} data-focus-target="" data-pageant-item="heading.apply-title" className="pgs-conv-h2">
              {notice.state === 'closed' ? 'Las postulaciones ya cerraron' : 'Las postulaciones abrirán pronto'}
            </h2>
            <p>
              {notice.state === 'closed'
                ? `La convocatoria de ${site.name} ya no recibe postulaciones.`
                : notice.opensAtLabel
                  ? `La convocatoria de ${site.name} abre el ${notice.opensAtLabel}.`
                  : `Aún no está abierta la convocatoria de ${site.name}.`}
            </p>
            <HelpContacts site={site} />
          </div>
        </div>
      </section>
    );
  }
  return (
    <section id="postula" className={sectionClasses(ctx, 'postula', 'pgs-conv-apply')} aria-labelledby="pgs-apply-title" {...ctx.editKey('postula')}>
      {ctx.overlays.postula}
      <div className="pgs-conv-wrap pgs-conv-apply-grid">
        <header className="pgs-conv-apply-head">
          <Eyebrow ctx={ctx} id="postula" text="" />
          <Title ctx={ctx} id="postula" lead="Tu" accent="postulación" titleId="pgs-apply-title" item="heading.apply-title" />
          <p className="pgs-conv-apply-reqs">{requirementSummary(registration.requirements).join(' · ')}</p>
        </header>
        <div id="formulario-inscripcion" className="pgs-conv-apply-form">
          <CandidateApplicationForm variant="convocatoria" token={registration.token} requirements={registration.requirements} privacyHref={privacyHrefFor(registration.token)} />
        </div>
        <aside className="pgs-conv-aside" aria-label="Antes de enviar">
          <h3 className="pgs-conv-h3">Tu folio</h3>
          <p>Cuando el sistema confirme que recibió tu postulación, verás tu folio en esta página. Guárdalo: es tu comprobante.</p>
          {(site.whatsapp || site.contactEmail) && (
            <>
              <h3 className="pgs-conv-h3">¿Necesitas ayuda?</h3>
              <HelpContacts site={site} />
              <p>Por chat no envíes tu RUT ni tus fotos.</p>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}

// ── Preguntas y festival ─────────────────────────────────────────────────────

/** Las preguntas de la postulación más las del certamen (entradas, votación…). */
export function convocatoriaQuestions(site: PublicPageantSite, view: PageantView): Array<{ q: string; a: string }> {
  const requirements = site.registration?.requirements;
  if (!requirements) return view.faq;
  return [...convocatoriaFaq(requirements, { whatsapp: Boolean(site.whatsapp), email: site.contactEmail }), ...view.faq.filter((item) => item.q !== APPLY_QUESTION)];
}

export function ConvocatoriaFaq({ ctx }: { ctx: ConvocatoriaContext }) {
  return (
    <section id="preguntas" className={sectionClasses(ctx, 'preguntas', 'pgs-conv-faq')} aria-labelledby="pgs-faq-title" {...ctx.editKey('preguntas')}>
      {ctx.overlays.preguntas}
      <div className="pgs-conv-wrap pgs-conv-split">
        <div>
          <Eyebrow ctx={ctx} id="preguntas" text="Dudas" />
          <Title ctx={ctx} id="preguntas" lead="Preguntas" accent="frecuentes" titleId="pgs-faq-title" item="heading.faq-title" />
        </div>
        <div className="pgs-conv-faq-list">
          {convocatoriaQuestions(ctx.site, ctx.view).map((item) => (
            <details key={item.q}>
              <summary>
                <span data-pageant-item={pageantNamedItem('preguntas.question', item.q)}>{item.q}</span>
                <Plus className="pgs-conv-faq-icon" />
              </summary>
              <p data-pageant-item={pageantNamedItem('preguntas.answer', item.q)}>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/** El evento anfitrión mientras no haya terminado. */
export const liveHost = (view: PageantView) => (view.host && view.host.phase !== 'past' ? view.host : null);

/** La gala (si tiene datos) y el festival del que es parte: un solo tramo secundario, sin cuenta regresiva. */
export function ConvocatoriaFestival({ ctx }: { ctx: ConvocatoriaContext }) {
  const { site, view } = ctx;
  const gala = view.gala || site.venueName || site.tickets;
  const host = liveHost(view);
  if (!gala && !host) return null;
  const HostTitle = gala ? 'h3' : 'h2';
  return (
    <section id="gala" className={sectionClasses(ctx, 'gala', 'pgs-conv-festival')} aria-labelledby="pgs-gala-title" {...ctx.editKey('gala')}>
      {ctx.overlays.gala}
      <div className="pgs-conv-wrap">
        {gala && (
          <div className="pgs-conv-gala">
            <Eyebrow ctx={ctx} id="gala" text="La gala final" />
            <Title ctx={ctx} id="gala" lead={site.venueName ?? 'La gala'} accent="" titleId="pgs-gala-title" item="heading.gala-title" />
            {(view.gala || site.venueAddress) && (
              <p className="pgs-conv-meta">
                {view.gala && (
                  <span>
                    <Calendar className="pgs-inline-icon" />
                    {view.gala.long}
                  </span>
                )}
                {site.venueAddress && (
                  <span>
                    <Pin className="pgs-inline-icon" />
                    {site.venueAddress}
                  </span>
                )}
              </p>
            )}
            <p className="pgs-conv-contacts">
              {site.tickets && (
                <a className="pgs-conv-link" href={site.tickets.href}>
                  <Ticket className="pgs-inline-icon" />
                  Comprar entradas
                </a>
              )}
              {view.mapsUrl && (
                <ExternalLink className="pgs-conv-link" href={view.mapsUrl}>
                  <Pin className="pgs-inline-icon" />
                  Cómo llegar
                </ExternalLink>
              )}
              {view.calendarUrl && (
                <ExternalLink className="pgs-conv-link" href={view.calendarUrl}>
                  <Calendar className="pgs-inline-icon" />
                  Agregar a mi calendario
                </ExternalLink>
              )}
            </p>
          </div>
        )}
        {host && (
          <div className="pgs-conv-host">
            {gala ? null : <Eyebrow ctx={ctx} id="gala" text={`${baseName(view)} es ${host.link}`} />}
            {gala && <p className="pgs-conv-kicker">{`${baseName(view)} es ${host.link}`}</p>}
            <HostTitle id={gala ? undefined : 'pgs-gala-title'} tabIndex={gala ? undefined : -1} data-focus-target={gala ? undefined : ''} className="pgs-conv-h2 pgs-conv-host-name">
              {host.name}
            </HostTitle>
            {(host.dates || host.venue) && <p className="pgs-conv-meta">{[host.dates, host.venue].filter(Boolean).join(' · ')}</p>}
            {site.registration && host.dates && <p className="pgs-conv-note">Son las fechas del festival, no el cierre de las postulaciones.</p>}
            {(host.href || host.instagram) && (
              <p className="pgs-conv-contacts">
                {host.href && (
                  <ExternalLink className="pgs-conv-link" href={host.href}>
                    Sitio del festival
                    <Arrow className="pgs-inline-icon" />
                  </ExternalLink>
                )}
                {host.instagram && (
                  <ExternalLink className="pgs-conv-link" href={`https://instagram.com/${host.instagram}`}>
                    <Instagram className="pgs-inline-icon" />@{host.instagram}
                  </ExternalLink>
                )}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

// ── Cierre ───────────────────────────────────────────────────────────────────

export function ConvocatoriaFooter({
  ctx,
  brandMark,
  logoFull,
  menu,
  links,
  onSponsor,
}: {
  ctx: ConvocatoriaContext;
  brandMark: ReactNode;
  logoFull: string | null;
  menu: Array<{ href: string; label: string }>;
  links: Array<{ id: string; label: string; href: string; newTab: boolean }>;
  /** Ir a la cara de auspiciadores; `null` si el certamen no la tiene. */
  onSponsor: ((from: Element) => void) | null;
}) {
  const { site, view } = ctx;
  const footer = site.creative?.footer;
  const showContact = footer?.showContact !== false;
  const shortName = baseName(view);
  // Un título del pie que solo repite el nombre (el logo ya lo dice) deja su lugar a la frase de cierre.
  const closing = footer?.title && !isAlreadySaid(footer.title, site.name) ? footer.title : closingLine(view.call.state, originOf(site), site.name);
  return (
    <footer className="pgs-footer pgs-conv-footer" {...(ctx.isEditing ? { 'data-edit-key': 'footer' } : {})}>
      {ctx.overlays.footer}
      <div className="pgs-conv-wrap">
        <div className="pgs-conv-closing">
          {logoFull ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="pgs-conv-footer-logo" src={logoFull} alt={site.name} loading="lazy" decoding="async" />
          ) : (
            brandMark
          )}
          <p data-pageant-item="footer.title" className="pgs-conv-closing-line">
            {closing}
          </p>
          {footer?.description && (
            <p data-pageant-item="footer.description" className="pgs-conv-note">
              {footer.description}
            </p>
          )}
          {site.registration && (
            <a className="pgs-btn is-gold" href="#postula">
              <span>Quiero postular</span>
              <Arrow className="pgs-btn-icon" />
            </a>
          )}
        </div>
        <div className="pgs-conv-footer-grid">
          {showContact && (site.whatsapp || site.contactEmail || site.instagramHandles.length > 0) && (
            <div className="pgs-conv-footer-contact">
              {site.whatsapp && (
                <ExternalLink className="pgs-conv-link" href={whatsappMessageUrl(site.whatsapp.href, helpMessage(site.name))}>
                  <Whatsapp className="pgs-inline-icon" />
                  {site.whatsapp.label}
                </ExternalLink>
              )}
              {site.contactEmail && (
                <a className="pgs-conv-link" href={`mailto:${site.contactEmail}`}>
                  <Mail className="pgs-inline-icon" />
                  {site.contactEmail}
                </a>
              )}
              {site.instagramHandles.map((handle) => (
                <ExternalLink key={handle} className="pgs-conv-link" href={`https://instagram.com/${handle}`}>
                  <Instagram className="pgs-inline-icon" />@{handle}
                </ExternalLink>
              ))}
            </div>
          )}
          {(menu.length > 0 || links.length > 0 || onSponsor) && (
            <nav className="pgs-conv-footer-nav" aria-label="Enlaces del pie de página">
              {menu.map((item) => (
                <a key={item.href} href={item.href}>
                  {item.label}
                </a>
              ))}
              {links.map((link) => (
                <a key={link.id} href={link.href} target={link.newTab ? '_blank' : undefined} rel={link.newTab ? 'noopener noreferrer' : undefined}>
                  {link.label}
                </a>
              ))}
              {onSponsor && (
                <button type="button" onClick={(event) => onSponsor(event.currentTarget)}>
                  Ser sponsor
                </button>
              )}
            </nav>
          )}
        </div>
        <FooterPartnersBand partners={site.footerPartners} />
        <div className="pgs-conv-legal">
          <p>{footer?.copyright || <>© {view.title.edition ?? ''} {shortName}</>}</p>
          <p>
            {/* En otra pestaña: leer la política no borra lo que se lleva escrito en el formulario. */}
            <a href={privacyHrefFor(site.registration?.token)} target="_blank" rel="noopener">
              Política de privacidad
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
