import type { SiteIntro } from '@/lib/web-sites/theme';
import { Img } from './parts';

/**
 * Marca la visita: la primera vez deja correr el telón y, en las páginas
 * siguientes de la misma sesión, `data-ws-seen` lo apaga antes de pintarse.
 * Es una constante (nada del usuario entra) y, si falla, el telón se va solo:
 * es CSS, nunca bloquea el sitio ni recibe clics.
 */
const INTRO_ONCE = "try{if(sessionStorage.getItem('ws-intro'))document.documentElement.setAttribute('data-ws-seen','');else sessionStorage.setItem('ws-intro','1')}catch(e){document.documentElement.setAttribute('data-ws-seen','')}";

/** Telón de bienvenida (`theme.intro`): logo o nombre del sitio, una vez por visita, solo en el inicio publicado. */
export default function IntroCurtain({ intro, name, logoUrl }: { intro: Exclude<SiteIntro, 'none'>; name: string; logoUrl: string | null }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: INTRO_ONCE }} />
      <div aria-hidden="true" className={`ws-intro ws-intro-${intro}`}>
        <span className="ws-intro-panel" />
        {intro === 'doors' && <span className="ws-intro-panel" />}
        <span className="ws-intro-brand">
          <Img src={logoUrl} alt="" eager />
          <span>{name}</span>
          <span className="ws-intro-line" />
        </span>
      </div>
    </>
  );
}
