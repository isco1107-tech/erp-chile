'use client';

import { useId, useState, type CSSProperties, type ReactNode } from 'react';

export interface PanelItem {
  title: string;
  media: ReactNode;
  body: ReactNode;
}

/**
 * «Paneles»: columnas altas con foto; la elegida se abre y las demás se
 * angostan. Se elige con el mouse encima, un toque o el teclado (cada panel
 * cerrado es un botón). En el celular no hay nada que abrir: van todos con su
 * texto a la vista, uno bajo otro (`site-css-fx.ts`).
 */
export default function Panels({ items }: { items: PanelItem[] }) {
  const id = useId();
  const [active, setActive] = useState(0);
  return (
    <ul className="ws-panels" style={{ '--grow': items.length + 2 } as CSSProperties}>
      {items.map((item, index) => {
        const open = index === active;
        return (
          <li key={index} className="ws-panel ws-tone-dark ws-bg" data-active={open ? '' : undefined} onPointerEnter={(event) => event.pointerType === 'mouse' && setActive(index)}>
            {item.media}
            <span aria-hidden="true" className="ws-panel-shade" />
            <button type="button" className="ws-panel-tab" aria-expanded={open} aria-controls={`${id}-${index}`} onClick={() => setActive(index)} onFocus={() => setActive(index)}>
              <span data-truncate="">{item.title}</span>
            </button>
            <div id={`${id}-${index}`} className="ws-panel-body">
              {item.body}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
