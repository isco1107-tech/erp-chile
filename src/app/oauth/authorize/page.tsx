import SameSiteContinue from './SameSiteContinue';

export const metadata = { title: 'Conectar con Aether', robots: { index: false } };

/**
 * Puerta de entrada OAuth. La persona llega desde otro sitio (claude.ai, chatgpt.com) y la cookie de
 * sesión es `sameSite=strict`, así que acá no viaja: esta página solo da el salto a `/oauth/consent`
 * desde nuestro propio dominio, donde la sesión sí se ve. No decide nada.
 */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) if (typeof value === 'string') query.set(key, value);
  return <SameSiteContinue href={`/oauth/consent?${query.toString()}`} />;
}
