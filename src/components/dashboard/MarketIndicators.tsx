import { Landmark } from 'lucide-react';
import { formatMoney } from '@/lib/currency/codes';
import type { MarketIndicator } from '@/lib/currency/market-indicators';
import { getCompanyIndicators } from '@/modules/currency/services/market-indicators.service';

function formatAsOf(date: Date): string {
  return new Intl.DateTimeFormat('es-CL', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'America/Santiago',
  }).format(date);
}

/** Los valores oficiales del día traen medianoche: solo se muestra el día. */
function isDayOnly(date: Date): boolean {
  return date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0 && [0, 3, 4].includes(date.getUTCHours());
}

function formatDay(date: Date): string {
  return new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(date);
}

function money(indicator: MarketIndicator, amount: number): string {
  return formatMoney(amount, indicator.unit);
}

/**
 * Franja de indicadores de mercado del inicio. Si el proveedor no responde no
 * muestra nada (nunca un valor inventado).
 */
export async function MarketIndicators({ companyId, countryCode, baseCurrency }: { companyId: string; countryCode: string; baseCurrency: string }) {
  const { indicators } = await getCompanyIndicators(companyId, countryCode, baseCurrency);
  if (indicators.length === 0) return null;

  return (
    <section aria-label="Indicadores de mercado" className="rounded-lg border border-border bg-card p-4 shadow-card">
      <h2 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Landmark className="size-3.5" strokeWidth={2} />
        Indicadores de hoy
      </h2>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {indicators.map((item) => (
          <div key={item.key}>
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <p className="text-lg font-semibold tabular-nums text-foreground">{money(item, item.value)}</p>
            <p className="text-[11px] text-muted-foreground">
              {item.buy ? `Compra ${money(item, item.buy)} · ` : ''}
              {isDayOnly(item.asOf) ? formatDay(item.asOf) : formatAsOf(item.asOf)}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
