'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, ShoppingBasket } from 'lucide-react';
import { CUSTOMER_DISPLAY_CHANNEL, parseDisplayMessage, type CustomerDisplayMessage } from '@/lib/pos/customer-display';

/**
 * Lo que ve el cliente en el segundo monitor: los productos que va pasando el
 * cajero, el total grande y, al cobrar, el vuelto. Escucha a la caja del mismo
 * equipo; si la caja todavía no habló, le pide el estado con un «hello».
 */
export default function CustomerDisplay({ fallbackCompanyName }: { fallbackCompanyName: string }) {
  const [message, setMessage] = useState<CustomerDisplayMessage>({ kind: 'idle', companyName: fallbackCompanyName });
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') {
      setSupported(false);
      return;
    }
    const channel = new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL);
    channel.onmessage = (event: MessageEvent) => {
      const next = parseDisplayMessage(event.data);
      if (next && next.kind !== 'hello') setMessage(next);
    };
    channel.postMessage({ kind: 'hello' });
    return () => channel.close();
  }, []);

  const companyName = message.kind === 'hello' ? fallbackCompanyName : message.companyName || fallbackCompanyName;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b border-border bg-primary px-6 py-4 text-primary-foreground">
        <p className="text-xl font-semibold [overflow-wrap:anywhere] sm:text-2xl">{companyName}</p>
      </header>
      <main className="flex flex-1 flex-col p-4 sm:p-8" aria-live="polite">
        {!supported && <p role="alert" className="m-auto max-w-md text-center text-lg text-muted-foreground">Este navegador no puede recibir datos de la caja. Usa Chrome o Edge actualizado en el mismo equipo de la caja.</p>}
        {supported && message.kind === 'idle' && (
          <div className="m-auto text-center">
            <ShoppingBasket className="mx-auto size-16 text-muted-foreground/60" aria-hidden="true" />
            <p className="mt-4 text-3xl font-semibold sm:text-5xl">¡Bienvenido!</p>
            <p className="mt-2 text-lg text-muted-foreground">Aquí verás tus productos y el total.</p>
          </div>
        )}
        {supported && message.kind === 'cart' && (
          <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
            <ul className="min-h-0 divide-y divide-border overflow-y-auto rounded-2xl border border-border bg-card">
              {message.hiddenLines > 0 && <li className="px-4 py-2 text-sm text-muted-foreground">… y {message.hiddenLines} productos más arriba</li>}
              {message.lines.map((line, index) => (
                <li key={`${index}-${line.name}`} className="flex items-baseline justify-between gap-4 px-4 py-3 text-lg sm:text-2xl">
                  <span className="min-w-0 [overflow-wrap:anywhere]"><span className="text-muted-foreground tabular-nums">{line.quantity} ×</span> {line.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{line.total}</span>
                </li>
              ))}
            </ul>
            <section className="flex flex-col justify-center rounded-2xl bg-primary p-6 text-primary-foreground">
              <p className="text-lg opacity-80">Total a pagar</p>
              <p className="mt-2 text-5xl font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-7xl">{message.total}</p>
              <p className="mt-3 text-lg opacity-80">{message.units}</p>
            </section>
          </div>
        )}
        {supported && message.kind === 'done' && (
          <div className="m-auto w-full max-w-2xl rounded-3xl border-2 border-success/40 bg-success-soft p-8 text-center text-success">
            <CheckCircle2 className="mx-auto size-16" aria-hidden="true" />
            <p className="mt-4 text-3xl font-semibold sm:text-5xl">¡Gracias por tu compra!</p>
            <p className="mt-4 text-2xl tabular-nums">Total {message.total}</p>
            {message.received && <p className="mt-1 text-xl tabular-nums">Recibido {message.received}</p>}
            {message.change && <p className="mt-4 text-4xl font-bold tabular-nums sm:text-6xl">Vuelto {message.change}</p>}
            {message.provisional && <p className="mt-4 text-base">Te entregamos un comprobante provisorio: la boleta se emite al volver la conexión.</p>}
          </div>
        )}
      </main>
    </div>
  );
}
