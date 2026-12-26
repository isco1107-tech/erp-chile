import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { isBlockEmpty, isExitTransition, type SectionTransition, type WebSiteBlock } from '@/lib/web-sites/blocks';
import { documentFromBlocks, findPage, homeOf, pageBlockAnchors, publishedPages, type SiteDocument } from '@/lib/web-sites/site';
import { themeVariables, type WebSiteTheme } from '@/lib/web-sites/theme';
import { SITE_FONT_CLASSES } from './site-fonts';
import type { RenderCtx, StoreRenderInfo } from './site/context';
import CursorFx from './site/CursorFx';
import { MobileActionBar, WhatsappFloat } from './site/FloatingActions';
import IntroCurtain from './site/IntroCurtain';
import MotionRuntime from './site/MotionRuntime';
import { buildNavItems } from './site/nav';
import { cx } from './site/parts';
import SectionFrame, { EmptyBlock } from './site/SectionFrame';
import { renderSection } from './site/sections';
import SiteFooter, { footerTone } from './site/SiteFooter';
import SiteHeader, { Announcement } from './site/SiteHeader';
import { pageTransitionCss, SITE_CSS } from './site/site-css';
import { blockHeadingText, resolveAlign, sectionBleeds, sectionLook, toneVariables, type Tone } from './site/tone';

/**
 * Pinta un sitio armado en modo guiado: encabezado con menú, las secciones de
 * una página, pie, botón flotante de WhatsApp y barra de acciones del celular.
 * Lo usan la página pública y la vista previa del editor, así que lo que se ve
 * mientras se edita es lo que se publica.
 *
 * Seguridad: todo texto pasa como texto de React (escapado), todo enlace por
 * `resolveLink` y toda imagen por `safeImageSrc`; el CSS es una constante y el
 * tema llega como variables validadas. Un bloque nunca inyecta HTML ni
 * `javascript:`.
 *
 * Es responsivo por el ANCHO DEL CONTENEDOR (container queries), no por el de
 * la ventana: la vista "celular" del editor se ve como un celular real. El
 * componente raíz no usa hooks (sirve desde un Server Component); las piezas
 * interactivas (`Countdown`, `MobileMenu`, `SiteForm`) son componentes de
 * cliente aparte.
 */

/** Identificador de la «página» virtual con que se pinta una pantalla de la tienda. */
export const STORE_VIRTUAL_PAGE_ID = '__store__';

export interface SiteRendererProps {
  name: string;
  /** Secciones integradas en academia o certamen, sin otro encabezado, pie ni main. */
  embedded?: boolean;
  /** Pinta un tramo, conservando los enlaces y anclas del documento completo. */
  embeddedSection?: { id?: string; blocks: WebSiteBlock[] };
  beforeBlock?: (block: WebSiteBlock) => ReactNode;
  renderCanvasLayer?: RenderCtx['renderCanvasLayer'];
  logoUrl: string | null;
  theme: WebSiteTheme;
  /** Sitio completo. */
  document?: SiteDocument;
  /** Compatibilidad: sin `document`, un sitio de una página hecho con estas secciones. */
  blocks?: WebSiteBlock[];
  /** Página a pintar; por omisión la de inicio. */
  pageId?: string;
  slug: string;
  mode: 'public' | 'preview';
  /** `/web/<slug>` (por omisión) o `''` en un dominio propio. */
  basePath?: string;
  /** Solo vista previa: un enlace a otra página del sitio. */
  onNavigate?: (pageId: string, anchor: string | null) => void;
  /** Solo vista previa: clic en una sección para editarla. */
  onSelectBlock?: (blockId: string) => void;
  /** Solo vista previa: sección resaltada. */
  selectedBlockId?: string | null;
  /** Tienda abierta del sitio: el encabezado muestra «Tienda» y el carrito. Solo en el sitio publicado. */
  store?: StoreRenderInfo;
  /** Pantalla de la tienda (catálogo, producto, carrito…): reemplaza las secciones de la página y conserva el encabezado, el pie y el tema. */
  content?: ReactNode;
  commerce?: RenderCtx['commerce'];
  rootClassName?: string;
  extraCss?: string;
  /** `false` cuando quien lo incrusta ya puso la hoja (`SITE_CSS`) una vez: el micrositio intercala varios tramos. */
  withCss?: boolean;
  /**
   * Solo vista previa: mostrar el movimiento (apariciones al bajar, títulos,
   * cascada, parallax) como en el sitio publicado. Por omisión la vista previa
   * va quieta para editar tranquilo.
   */
  previewMotion?: boolean;
}

export default function SiteRenderer({
  embedded = false,
  embeddedSection,
  beforeBlock,
  renderCanvasLayer,
  name,
  logoUrl,
  theme,
  document,
  blocks,
  pageId,
  slug,
  mode,
  basePath,
  onNavigate,
  onSelectBlock,
  selectedBlockId,
  store,
  content,
  commerce,
  rootClassName,
  extraCss = '',
  withCss = true,
  previewMotion = false,
}: SiteRendererProps) {
  const preview = mode === 'preview';
  const motion = !preview || previewMotion;
  const source = document ?? documentFromBlocks(blocks ?? [], theme);
  const doc = embedded ? { ...source, header: { ...source.header, enabled: false }, footer: { ...source.footer, enabled: false } } : source;
  const requested = pageId ? (preview ? findPage(doc, pageId) : publishedPages(doc).find((entry) => entry.id === pageId)) : null;
  // Una pantalla de la tienda no es ninguna página del sitio: con una página virtual, los enlaces del menú a las
  // secciones del inicio (#servicios) salen como «/#servicios» y no como un ancla que aquí no existe.
  const page = content ? { ...homeOf(doc), id: STORE_VIRTUAL_PAGE_ID, blocks: [] } : (requested ?? homeOf(doc));
  const selectable = preview && Boolean(onSelectBlock);

  // Se pintan las secciones visibles con contenido; en la vista previa, las vacías salen como marcador para poder elegirlas.
  const shown = (embeddedSection?.blocks ?? page.blocks).filter((block) => beforeBlock || (!block.hidden && (preview || !isBlockEmpty(block))));
  const anchors = pageBlockAnchors(page);
  const renderedAnchors = new Set(shown.flatMap((block) => (anchors.get(block.id) ? [anchors.get(block.id) as string] : [])));

  const ctx: RenderCtx = {
    doc,
    page,
    basePath: basePath ?? `/web/${slug}`,
    slug,
    preview,
    idPrefix: preview ? 'wsp-' : '',
    onNavigate,
    navigate: true,
    // La pantalla de la tienda trae su propio título principal.
    h1BlockId: embedded || content ? null : (shown.find((block) => blockHeadingText(block))?.id ?? null),
    siteWidth: theme.width,
    titleEffect: theme.titleEffect,
    headingEffects: theme.headingEffects,
    counters: theme.counters,
    store: preview && !commerce ? undefined : store,
    commerce,
    renderCanvasLayer,
  };
  const bodyCtx: RenderCtx = selectable ? { ...ctx, navigate: false } : ctx;

  const first = shown[0];
  const firstEmpty = first ? isBlockEmpty(first) : false;
  const overlayTone = !content && first && first.type === 'hero' && !firstEmpty ? sectionLook(first).tone : null;
  const overlay = doc.header.enabled && doc.header.style === 'transparent' && overlayTone !== null;
  const items = doc.header.enabled || doc.footer.enabled ? buildNavItems(ctx, renderedAnchors) : [];

  const rootStyle = { ...themeVariables(theme), ...toneVariables(theme) } as CSSProperties;
  const mainId = `${ctx.idPrefix}${embedded ? 'creative-main' : 'main'}${embeddedSection?.id ? `-${embeddedSection.id}` : ''}`;
  const MainTag = embedded ? 'div' : 'main';
  const looks = shown.map((block) => sectionLook(block));
  // Lo que viene después de cada sección (para pintar su borde con forma): la siguiente o el pie.
  const afterLast: Tone = doc.footer.enabled ? footerTone(doc.footer.style) : 'default';
  const nextTones: Tone[] = shown.map((_, index) => {
    const next = looks[index + 1];
    if (!next) return afterLast;
    return next.image ? 'dark' : next.tone;
  });

  // Una salida necesita algo que tape a la sección (la última, solo el pie); una entrada, algo antes.
  const transitionOf = (block: WebSiteBlock, index: number): SectionTransition => {
    const { transition } = block.style;
    const possible = isExitTransition(transition) ? index < shown.length - 1 || doc.footer.enabled : index > 0;
    return possible ? transition : 'none';
  };

  return (
    <div
      className={cx('ws-root', SITE_FONT_CLASSES, rootClassName)}
      style={rootStyle}
      data-ws-root=""
      data-btn={theme.buttonStyle}
      data-card={theme.cardStyle}
      data-anim={motion ? theme.animation : 'none'}
      data-motion={motion ? '' : undefined}
      data-cascade={theme.cascade ? '' : undefined}
      data-hover={theme.hoverEffect}
      data-title-fx={theme.titleEffect}
      data-btn-fx={theme.buttonEffect === 'none' ? undefined : theme.buttonEffect}
      data-clip={embedded ? '' : undefined}
    >
      {withCss && <style>{SITE_CSS + extraCss}</style>}
      {!preview && !embedded && theme.pageTransitions && <style>{pageTransitionCss(theme.pageTransitionStyle)}</style>}
      {!preview && !embedded && theme.scrollProgress && <div aria-hidden="true" className="ws-scroll-progress" />}
      {(theme.hoverEffect === 'tilt' || theme.hoverEffect === 'spotlight' || theme.buttonEffect === 'magnetic') && <MotionRuntime effect={theme.hoverEffect} magnetic={theme.buttonEffect === 'magnetic'} />}
      {!preview && !embedded && theme.cursorEffect !== 'none' && <CursorFx effect={theme.cursorEffect} />}
      {!preview && !embedded && !content && theme.intro !== 'none' && page.id === homeOf(doc).id && <IntroCurtain intro={theme.intro} name={name} logoUrl={logoUrl} />}
      <div className={cx('@container flex flex-col', !preview && !embedded && 'min-h-dvh')}>
        {!preview && !embedded && (
          <a href={`#${mainId}`} className="ws-skip">
            Saltar al contenido
          </a>
        )}
        {doc.header.enabled && <Announcement ctx={ctx} />}
        {doc.header.enabled && <SiteHeader ctx={ctx} name={name} logoUrl={logoUrl} items={items} overlayTone={overlayTone} />}
        <MainTag id={mainId} tabIndex={-1} className="grow outline-none">
          {content ??
            shown.map((block, index) => {
              const look = looks[index]!;
              const empty = isBlockEmpty(block);
              return (
                <Fragment key={block.id}>
                  {beforeBlock?.(block)}
                  <SectionFrame
                    ctx={bodyCtx}
                    block={block}
                    anchor={anchors.get(block.id) ?? block.id}
                    look={look}
                    align={resolveAlign(block)}
                    bleed={sectionBleeds(block)}
                    glow={block.type === 'hero' && (block.variant === 'center' || block.variant === 'full' || block.variant === 'card')}
                    underHeader={overlay && index === 0}
                    nextTone={nextTones[index]}
                    transition={transitionOf(block, index)}
                    onSelect={selectable ? onSelectBlock : undefined}
                    selected={selectable && selectedBlockId === block.id}
                  >
                    {empty ? <EmptyBlock block={block} /> : renderSection(block, embeddedSection ? { ...bodyCtx, pageantBlockId: block.id } : bodyCtx, resolveAlign(block) === 'center', look, theme)}
                  </SectionFrame>
                </Fragment>
              );
            })}
        </MainTag>
        <SiteFooter ctx={ctx} name={name} logoUrl={logoUrl} items={items} />
        {!embedded && <MobileActionBar ctx={ctx} />}
        {!embedded && <WhatsappFloat ctx={ctx} />}
      </div>
    </div>
  );
}
