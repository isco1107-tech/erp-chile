import { ArrowUpRight } from 'lucide-react';
import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { parseRichText, richTextPlain, type RichInline } from '@/lib/web-sites/rich-text';
import type { WebSiteTheme } from '@/lib/web-sites/theme';
import { resolveIn, type RenderCtx } from '../context';
import HeroGala from '../HeroGala';
import LoopBox from '../LoopBox';
import Marquee from '../Marquee';
import { cx, Fit, giantTitle, HeadingTag, hasPhoto, heroTitleClass, Photo, SectionHeading, TitleText } from '../parts';
import Pinned from '../Pinned';
import SiteLink from '../SiteLink';
import { ActionButtons, initials, type SectionProps } from '../sections/shared';
import { stageColors } from '../tone';
import Confetti from './Confetti';
import TiaraDrawing from './TiaraDrawing';

/**
 * Familia «Gala»: diseños de escena, pensados para certámenes, academias de
 * modelaje, premios y todo lo que se presenta sobre un escenario. Son
 * variantes de secciones que ya existen (mismos campos); el movimiento vive en
 * `gala-css.ts`, siempre con una versión quieta y completa.
 */

const vars = (values: Record<string, string | number>) => values as CSSProperties;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/** Título gigante: lo más grande que permiten su palabra más larga y su columna. */
function Giant({ as: Tag, text, className, children }: { as: 'h1' | 'h2' | 'h3'; text: string; className?: string | false; children?: ReactNode }) {
  return (
    <Fit>
      <Tag className={cx('ws-h ws-t-giant', className)} style={giantTitle(text)}>
        {children ?? text}
      </Tag>
    </Fit>
  );
}

function HeroTitle({ block, ctx }: Pick<SectionProps<'hero'>, 'block' | 'ctx'>) {
  if (!block.title) return null;
  return (
    <Giant as={ctx.h1BlockId === block.id ? 'h1' : 'h2'} text={block.title} className={heroTitleClass(ctx)}>
      <TitleText ctx={ctx} text={block.title} />
    </Giant>
  );
}

function HeroWords({ block, ctx, center }: SectionProps<'hero'>) {
  return (
    <>
      {block.eyebrow && <p className="ws-eyebrow mb-4">{block.eyebrow}</p>}
      <HeroTitle block={block} ctx={ctx} />
      {block.subtitle && <p className={cx('ws-muted mt-5 max-w-2xl text-lg leading-relaxed @2xl:text-xl', center && 'mx-auto')}>{block.subtitle}</p>}
      <ActionButtons ctx={ctx} center={center} primary={{ label: block.ctaLabel, href: block.ctaHref }} secondary={{ label: block.secondaryLabel, href: block.secondaryHref }} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Portadas
// ---------------------------------------------------------------------------

export function GalaHero({ block, ctx, center, theme }: SectionProps<'hero'> & { theme: WebSiteTheme }) {
  return (
    <HeroGala colors={stageColors(theme)}>
      <div className={cx('ws-gala-copy', center ? 'text-center' : 'text-left')}>
        <HeroWords block={block} ctx={ctx} center={center} />
      </div>
    </HeroGala>
  );
}

/** Retrato en un arco de neón. */
function Archway({ ctx, src, alt, name, eager = false }: { ctx: RenderCtx; src: string; alt: string; name: string; eager?: boolean }) {
  return (
    <span className="ws-archway">
      <span className="ws-archway-photo">
        {hasPhoto(ctx, src) ? (
          <Photo ctx={ctx} src={src} alt={alt} eager={eager} className="h-full w-full object-cover object-[50%_20%]" />
        ) : (
          <span aria-hidden="true" className="ws-h flex h-full w-full items-center justify-center text-6xl opacity-40">
            {initials(name)}
          </span>
        )}
        <span aria-hidden="true" className="ws-archway-shade" />
      </span>
      <span aria-hidden="true" className="ws-archway-neon" />
    </span>
  );
}

export function ArchesHero({ block, ctx, center }: SectionProps<'hero'>) {
  // La foto principal va al centro: con dos retratos extra queda flanqueada, como un podio.
  const main = { url: block.imageUrl, alt: '', caption: '', eyebrow: '', href: '' };
  const extra = block.images.filter((image) => hasPhoto(ctx, image.url));
  const all = hasPhoto(ctx, block.imageUrl) ? [...extra.slice(0, 1), main, ...extra.slice(1)] : extra;
  return (
    <div className="ws-arches" data-n={`n${all.length}`}>
      <div aria-hidden="true" className="ws-arches-glow" />
      <div className={cx('ws-arches-copy', center && 'text-center')}>
        <HeroWords block={block} ctx={ctx} center={center} />
      </div>
      {all.length > 0 && (
        <ul className="ws-arches-row">
          {all.map((image, index) => {
            const link = resolveIn(ctx, image.href);
            const body = (
              <>
                <Archway ctx={ctx} src={image.url} alt={image.alt} name={image.caption || block.title} eager />
                {(image.caption || image.eyebrow) && (
                  <span className="ws-fit mt-4 block text-center">
                    {image.caption && (
                      <span className="ws-h ws-arches-name" style={giantTitle(image.caption)}>
                        {image.caption}
                      </span>
                    )}
                    {image.eyebrow && <span className="ws-muted mt-1 block text-sm">{image.eyebrow}</span>}
                  </span>
                )}
              </>
            );
            return (
              <li key={index} className="ws-arches-item" style={vars({ '--i': index })}>
                {link ? (
                  <SiteLink ctx={ctx} link={link} className="block">
                    {body}
                  </SiteLink>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface PosterProps {
  ctx: RenderCtx;
  src: string;
  alt: string;
  side: 'left' | 'right';
  priority?: boolean;
  className?: string;
  /** Queda fija mientras se baja (`Pinned`). */
  pin?: boolean;
  /** Capa que cubre el afiche entero (el oscurecido de los actos). */
  layer?: ReactNode;
  children: ReactNode;
}

/** Afiche: la foto llena un costado y se funde con el color de la franja; el texto se apoya encima. */
function Poster({ ctx, src, alt, side, priority = false, className, pin = false, layer, children }: PosterProps) {
  const photo = hasPhoto(ctx, src);
  return (
    <div className={cx('ws-poster', className)} data-side={side} data-photo={photo ? '' : undefined} data-pin={pin ? '' : undefined}>
      {photo && (
        <div className="ws-poster-media">
          <div className="ws-poster-clip">
            <Photo ctx={ctx} src={src} alt={alt} priority={priority} className="ws-poster-img" />
          </div>
          <span aria-hidden="true" className="ws-poster-shade" />
        </div>
      )}
      {layer}
      <div className="ws-poster-copy">
        <div className="ws-poster-in">{children}</div>
      </div>
    </div>
  );
}

export function PosterHero({ block, ctx }: SectionProps<'hero'>) {
  return (
    <Poster ctx={ctx} src={block.imageUrl} alt="" side="right" priority className="ws-poster-hero">
      <HeroWords block={block} ctx={ctx} center={false} />
    </Poster>
  );
}

export function PosterSplit({ block, ctx, children }: Omit<SectionProps<'split'>, 'center'> & { children: ReactNode }) {
  return (
    <Poster ctx={ctx} src={block.imageUrl} alt={block.alt} side={block.imageSide}>
      {children}
    </Poster>
  );
}

// ---------------------------------------------------------------------------
// Secciones
// ---------------------------------------------------------------------------

/** Encabezado de una escena de borde a borde: recupera el margen que la franja no pone. */
function SceneHead({ ctx, block, center, className }: { ctx: RenderCtx; block: { id: string; heading: string; intro: string }; center: boolean; className?: string }) {
  if (!block.heading && !block.intro) return null;
  return (
    <div className={cx('ws-scene-head', className)}>
      <SectionHeading ctx={ctx} blockId={block.id} center={center} title={block.heading} intro={block.intro} size="xl" className="mb-0 max-w-4xl @2xl:mb-0" />
    </div>
  );
}

/** «Actos»: cada servicio es un afiche a pantalla completa y el siguiente se desliza encima. */
export function ActsScene({ block, ctx, center }: SectionProps<'features'>) {
  const items = block.items.filter((item) => item.title || item.text);
  return (
    <div>
      <SceneHead ctx={ctx} block={block} center={center} />
      <Pinned className="ws-acts">
        {items.map((item, index) => {
          const link = resolveIn(ctx, item.href);
          return (
            <article key={index} className="ws-act">
              <Poster
                ctx={ctx}
                src={item.imageUrl}
                alt=""
                side={index % 2 === 0 ? 'right' : 'left'}
                className="ws-act-panel"
                pin
                layer={<span aria-hidden="true" className="ws-act-dim" />}
              >
                <p className="ws-eyebrow mb-4">Acto {ROMAN[index]}</p>
                {item.title && <Giant as="h3" text={item.title} />}
                {item.text && <p className="ws-muted mt-5 max-w-xl text-lg leading-relaxed">{item.text}</p>}
                {link && (
                  <SiteLink ctx={ctx} link={link} className="ws-btn ws-btn-alt mt-8">
                    Ver más
                    {item.title && <span className="sr-only"> sobre {item.title}</span>}
                  </SiteLink>
                )}
              </Poster>
              {index < items.length - 1 && <span aria-hidden="true" className="ws-pin-run" />}
            </article>
          );
        })}
      </Pinned>
    </div>
  );
}

/** «Titulares»: filas anchas, como la portada de un diario. */
export function HeadlinesList({ block, ctx, center }: SectionProps<'features'>) {
  const items = block.items.filter((item) => item.title || item.text);
  return (
    <div>
      <SectionHeading ctx={ctx} blockId={block.id} center={center} title={block.heading} intro={block.intro} size="xl" className="max-w-4xl" />
      <ul className="ws-headlines">
        {items.map((item, index) => {
          const link = resolveIn(ctx, item.href);
          return (
            <li key={index}>
              <SiteLink ctx={ctx} link={link} className="ws-headline">
                {item.text && <span className="ws-headline-meta">{item.text}</span>}
                {item.title && (
                  <span className="ws-headline-title">
                    <Fit>
                      <h3 className="ws-h">{item.title}</h3>
                    </Fit>
                  </span>
                )}
                {link && <ArrowUpRight aria-hidden="true" className="ws-headline-arrow" />}
              </SiteLink>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const TUNNEL = [0, 1, 2, 3, 4, 5];

/** «Pasarela»: cada persona viene desde el fondo, se detiene al frente y sale por un costado. */
export function RunwayScene({ block, ctx, center }: SectionProps<'team'>) {
  const items = block.items.filter((member) => member.name);
  return (
    <div>
      <SceneHead ctx={ctx} block={block} center={center} />
      <Pinned className="ws-runway" style={vars({ '--n': items.length })}>
        <div className="ws-runway-stage" data-pin="">
          <div aria-hidden="true" className="ws-runway-set">
            <span className="ws-runway-floor" />
            <span className="ws-runway-rail" style={vars({ '--a': '52deg' })} />
            <span className="ws-runway-rail" style={vars({ '--a': '-52deg' })} />
            <span className="ws-runway-tunnel">
              {TUNNEL.map((z) => (
                <span key={z} className="ws-portal ws-runway-portal" style={vars({ '--z': z })} />
              ))}
            </span>
          </div>
          <ul className="ws-runway-cast" data-takes-turns="">
            {items.map((member, index) => (
              <li key={index} className="ws-runway-item" data-side={index % 2 === 0 ? 'right' : 'left'} style={vars({ '--i': index })}>
                <Archway ctx={ctx} src={member.photoUrl} alt="" name={member.name} />
                <div className="ws-runway-name">
                  <Giant as="h3" text={member.name} />
                  {member.role && <p className="mt-3 text-base font-semibold [color:var(--s-mark)] @2xl:text-lg">{member.role}</p>}
                  {member.bio && <p className="ws-muted mt-3 leading-relaxed">{member.bio}</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>
        <span aria-hidden="true" className="ws-pin-run" />
      </Pinned>
    </div>
  );
}

/** «De cine»: la frase en gigante; cada palabra se enciende al bajar. */
export function CinemaQuote({ block, ctx, center }: SectionProps<'quote'>) {
  const words = block.quote.split(/\s+/).filter(Boolean);
  const last = words.length - 1;
  return (
    <figure className={cx('ws-cine mx-auto max-w-6xl', center ? 'text-center' : 'text-left')} style={vars({ '--n': Math.max(1, words.length) })}>
      <Fit>
        <blockquote className="ws-h ws-t-giant ws-cine-quote" style={giantTitle(block.quote)}>
          {words.map((word, index) => (
            <Fragment key={index}>
              {index > 0 && ' '}
              <span className="ws-cine-word" style={vars({ '--i': index })}>
                {index === 0 && '“'}
                {word}
                {index === last && '”'}
              </span>
            </Fragment>
          ))}
        </blockquote>
      </Fit>
      {(block.author || block.role) && (
        <figcaption className={cx('mt-10 flex flex-col gap-4 @2xl:flex-row @2xl:items-center', center && 'items-center @2xl:justify-center')}>
          {hasPhoto(ctx, block.photoUrl) && <Photo ctx={ctx} src={block.photoUrl} alt="" className="size-20 shrink-0 rounded-full object-cover object-[50%_18%] ring-2 ring-[color:var(--s-mark)]" />}
          <span className={cx('min-w-0', center && hasPhoto(ctx, block.photoUrl) && '@2xl:text-left')}>
            {block.author && <span className="block text-lg font-semibold">{block.author}</span>}
            {block.role && <span className="ws-muted block">{block.role}</span>}
          </span>
        </figcaption>
      )}
    </figure>
  );
}

/** Las palabras de un texto con formato, cada una con su turno para encenderse; la negrita y los enlaces se conservan. */
function inkWords(ctx: RenderCtx, nodes: RichInline[], turn: { next: number }): ReactNode[] {
  return nodes.map((node, index) => {
    if (node.kind === 'text') {
      return (
        <Fragment key={index}>
          {node.text.split(/(\s+)/).map((part, position) =>
            part.trim() ? (
              <span key={position} className="ws-ink-word" style={vars({ '--i': turn.next++ })}>
                {part}
              </span>
            ) : (
              part
            )
          )}
        </Fragment>
      );
    }
    const inner = inkWords(ctx, node.children, turn);
    if (node.kind === 'strong') return <strong key={index}>{inner}</strong>;
    if (node.kind === 'em') return <em key={index}>{inner}</em>;
    const link = resolveIn(ctx, node.href);
    if (!link) return <Fragment key={index}>{inner}</Fragment>;
    return (
      <SiteLink key={index} ctx={ctx} link={link} className="underline decoration-1 underline-offset-[0.14em]">
        {inner}
      </SiteLink>
    );
  });
}

/** «Manifiesto»: un párrafo a tamaño de portada que se enciende palabra por palabra al bajar. */
export function ManifestoText({ block, ctx, center }: SectionProps<'text'>) {
  const turn = { next: 0 };
  const paragraphs = parseRichText(block.body)
    .flatMap((part) => (part.kind === 'p' ? part.lines : part.kind === 'h3' ? [part.content] : part.items))
    .map((nodes) => inkWords(ctx, nodes, turn));
  const plain = richTextPlain(block.body);
  const longest = Math.max(1, ...plain.split(/\s+/).map((word) => Array.from(word).length));
  const size = Math.min(160 / longest, 1100 / Math.max(1, Array.from(plain).length));
  return (
    <div className={cx('mx-auto max-w-6xl', center && 'text-center')}>
      {block.heading && (
        <HeadingTag ctx={ctx} blockId={block.id} className="ws-eyebrow mb-8">
          {block.heading}
        </HeadingTag>
      )}
      <Fit>
        <div className="ws-h ws-ink" style={vars({ '--n': Math.max(1, turn.next), '--ws-word': Math.round(size * 10) / 10 })}>
          {paragraphs.map((words, index) => (
            <p key={index}>{words}</p>
          ))}
        </div>
      </Fit>
    </div>
  );
}

/** Una fecha corta va en una sola línea («Años 50», «2011–2012») y su tamaño sale del texto completo. */
const isShortDate = (date: string) => Array.from(date).length <= 14;

/** «Recorrido»: la línea de tiempo pasa de lado mientras se baja, como una película cuyo primer cuadro es el título. */
export function ReelScene({ block, ctx, center }: SectionProps<'timeline'>) {
  const items = block.items.filter((item) => item.title || item.date || item.text);
  const photos = items.filter((item) => hasPhoto(ctx, item.imageUrl)).length;
  return (
    <Pinned className="ws-reel" style={vars({ '--n': items.length + photos })}>
      <div className="ws-reel-stage" data-pin="">
        <div className="ws-reel-film">
          <SceneHead ctx={ctx} block={block} center={center} className="ws-reel-head" />
          <ol className="ws-reel-track">
            {items.map((item, index) => (
              <li key={index} className="ws-reel-item">
                {item.date && (
                  <div className="ws-reel-when">
                    <Fit>
                      <p
                        className={cx('ws-h ws-reel-date', isShortDate(item.date) && 'whitespace-nowrap')}
                        style={giantTitle(isShortDate(item.date) ? item.date.replace(/\s/g, '-') : item.date)}
                      >
                        {item.date}
                      </p>
                    </Fit>
                  </div>
                )}
                <span aria-hidden="true" className="ws-reel-dot" />
                <div className="ws-reel-body">
                  {hasPhoto(ctx, item.imageUrl) && (
                    <div className="ws-reel-frame">
                      <Photo ctx={ctx} src={item.imageUrl} alt="" className="ws-reel-photo" />
                    </div>
                  )}
                  <div className="ws-reel-text">
                    {item.title && <h3 className="ws-h text-2xl @2xl:text-3xl">{item.title}</h3>}
                    {item.text && <p className="ws-muted mt-3 leading-relaxed">{item.text}</p>}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <span aria-hidden="true" className="ws-pin-run" />
    </Pinned>
  );
}

/** «Escalera»: cada paso es un peldaño con el borde encendido; en pantallas anchas suben hacia el último (tramos de 3 o 4). */
export function StairsScene({ block, ctx, center }: SectionProps<'steps'>) {
  const items = block.items.filter((item) => item.title || item.text);
  const flight = items.length <= 4 ? items.length : items.length <= 6 ? 3 : 4;
  return (
    <div>
      <SectionHeading ctx={ctx} blockId={block.id} center={center} title={block.heading} intro={block.intro} size="xl" className="max-w-4xl" />
      <ol className="ws-stairs grid" style={vars({ '--n': flight })}>
        {items.map((item, index) => (
          <li key={index} className="ws-stair" style={vars({ '--i': index % flight })}>
            <span aria-hidden="true" className="ws-h ws-stair-num">
              {index + 1}
            </span>
            <div className="min-w-0">
              {item.title && (
                <Fit>
                  <h3 className="ws-h ws-stair-title">{item.title}</h3>
                </Fit>
              )}
              {item.text && <p className="ws-muted mt-3 leading-relaxed">{item.text}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** «Bandas cruzadas»: dos bandas de satín que desfilan en sentidos opuestos (la segunda es un adorno). */
export function SashScene({ items, seconds }: { items: string[]; seconds: number }) {
  // Ancho estimado de un grupo (letra de 1,7 rem); se repite hasta cubrir con holgura una pantalla de 2560 px girada.
  const width = items.reduce((sum, item) => sum + item.length * 13 + 90, 0);
  const repeat = Math.ceil(4300 / Math.max(1, width));
  const run = Math.round((seconds * Math.max(1, width * repeat)) / 2600);
  const band = (texts: string[], tone: string) => (
    <div className={cx('ws-sash-band', tone)}>
      <Marquee
        repeat={repeat}
        seconds={run}
        groupClassName="gap-7 pr-7"
        items={texts.map((text, index) => (
          <span key={index} className="ws-h flex shrink-0 items-center gap-7 text-lg whitespace-nowrap @2xl:text-2xl">
            <span>{text}</span>
            <span aria-hidden="true" className="text-[.7em]">
              ✦
            </span>
          </span>
        ))}
      />
    </div>
  );
  return (
    <div className="ws-sash">
      <div aria-hidden="true" inert className="ws-sash-back">
        {band([...items].reverse(), 'ws-sash-pale')}
      </div>
      {band(items, 'ws-sash-gold')}
    </div>
  );
}

/**
 * «Gran final»: focos, la corona que se dibuja y el llamado en gigante. Con una
 * foto o un video de fondo, la imagen es la protagonista: no se dibuja la
 * corona y el texto baja al tercio inferior.
 */
export function FinaleScene({ block, ctx, center }: SectionProps<'cta'>) {
  const filmed = block.style.background === 'image' || block.style.background === 'video';
  return (
    <div className="ws-finale" data-filmed={filmed ? '' : undefined}>
      <LoopBox className="ws-finale-lights">
        <span className="ws-beam ws-finale-beam" style={vars({ '--x': '14%', '--a': '-24deg', '--b': '6deg', '--t': '13s' })} />
        <span className="ws-beam ws-finale-beam" style={vars({ '--x': '86%', '--a': '24deg', '--b': '-6deg', '--t': '16s' })} />
        <span className="ws-beam ws-finale-beam" style={vars({ '--x': '50%', '--a': '-9deg', '--b': '9deg', '--t': '19s' })} />
        <span className="ws-finale-veil" />
      </LoopBox>
      <Confetti />
      <div className={cx('ws-finale-in', center ? 'text-center' : 'text-left')}>
        {!filmed && <TiaraDrawing drawn className={cx('ws-finale-crown', center && 'mx-auto')} />}
        {block.title && <Giant as={ctx.h1BlockId === block.id ? 'h1' : 'h2'} text={block.title} />}
        {block.text && <p className={cx('ws-muted mt-6 max-w-2xl text-lg leading-relaxed @2xl:text-xl', center && 'mx-auto')}>{block.text}</p>}
        <ActionButtons ctx={ctx} center={center} primary={{ label: block.buttonLabel, href: block.buttonHref }} secondary={{ label: block.secondaryLabel, href: block.secondaryHref }} className="mt-10" />
      </div>
    </div>
  );
}
