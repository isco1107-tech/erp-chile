import { useId, type CSSProperties } from 'react';
import { cx } from '../parts';
import { tiaraSvg } from './tiara';

/**
 * La corona dibujada (SVG): respaldo de la portada «Gala» sin 3D y adorno del
 * cierre «Gran final». El oro sale del acento de la franja (`--s-mark`). Con
 * `drawn` cada alambre va en su propio trazo, para que se dibuje solo al
 * llegar (`ws-tiara-line` en `gala-css.ts`).
 */
export default function TiaraDrawing({ className, drawn = false }: { className?: string; drawn?: boolean }) {
  const id = `ws-tiara-${useId().replace(/[^\w-]/g, '')}`;
  const { viewBox, front, back, heart, gems } = tiaraSvg();
  const gold = (part: number, other = '#fff8e6'): CSSProperties => ({ stopColor: `color-mix(in srgb,var(--s-mark) ${part}%,${other})` });
  return (
    <svg viewBox={viewBox} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={cx('ws-tiara', className)}>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="-240" y1="-260" x2="190" y2="120">
        <stop offset="0" style={gold(28)} />
        <stop offset=".3" style={gold(78)} />
        <stop offset=".52" style={gold(22)} />
        <stop offset=".74" style={gold(92)} />
        <stop offset="1" style={gold(74, '#5a3a08')} />
      </linearGradient>
      <path d={back} stroke={`url(#${id})`} strokeWidth="5" opacity=".34" />
      {drawn ? (
        <g stroke={`url(#${id})`} strokeWidth="7.5">
          {front.map((wire, index) => (
            <path key={index} d={wire.d} pathLength={1} className="ws-tiara-line" style={{ '--at': wire.at } as CSSProperties} />
          ))}
        </g>
      ) : (
        <path d={front.map((wire) => wire.d).join('')} stroke={`url(#${id})`} strokeWidth="7.5" />
      )}
      <g className="ws-tiara-gems">
        <path d={heart} fill={`url(#${id})`} stroke={`url(#${id})`} strokeWidth="5" fillOpacity=".55" />
        {gems.map((gem, index) => (
          <circle key={index} cx={gem.x} cy={gem.y} r={gem.r} fill="#fffdf6" stroke={`url(#${id})`} strokeWidth="1.5" />
        ))}
      </g>
    </svg>
  );
}
