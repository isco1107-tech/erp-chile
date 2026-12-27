import type { CSSProperties } from 'react';
import LoopBox from '../LoopBox';

const share = (index: number, ratio: number) => (index * ratio + 0.13) % 1;

/**
 * Papelitos dorados del cierre «Gran final»: caen UNA vez, cuando la sección
 * aparece, y se van (nada queda girando). Repartidos con razones irracionales:
 * parejo, sin azar, igual en el servidor y en el navegador. Con «reducir
 * movimiento» quedan unos pocos quietos.
 */
const BITS = Array.from({ length: 46 }, (_, i) => {
  const near = share(i, 0.3247);
  const x = share(i, 0.618) * 100;
  const y = Math.round(share(i, 0.7548) * 92);
  // Quietos, los que quedarían detrás del texto no se dibujan: estorbarían la lectura.
  const behindText = y > 26 && y < 90 ? (x > 16 && x < 84 ? 'ws-confetti-mid' : 'ws-confetti-side') : '';
  const style = {
    '--x': `${Math.round(x * 10) / 10}%`,
    '--y': y,
    '--s': `${Math.round(7 + near * 9)}px`,
    '--d': `${Math.round(share(i, 0.4142) * 38) / 10}s`,
    '--t': `${Math.round((7.4 - near * 2.6) * 10) / 10}s`,
    '--dx': `${Math.round((share(i, 0.5698) - 0.5) * 220)}px`,
    '--r': `${Math.round((share(i, 0.8191) - 0.5) * 2600)}deg`,
  } as CSSProperties;
  return { style, className: ['ws-confetti-bit', i % 3 === 1 && 'ws-confetti-pale', behindText].filter(Boolean).join(' ') };
});

export default function Confetti() {
  return (
    <LoopBox className="ws-confetti">
      {BITS.map((bit, index) => (
        <span key={index} className={bit.className} style={bit.style} />
      ))}
    </LoopBox>
  );
}
