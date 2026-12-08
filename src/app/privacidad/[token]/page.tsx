import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import LegalDocumentLayout from '@/components/legal/LegalDocumentLayout';
import { getAppUrl } from '@/lib/email/mailer';
import { loadCompanyPolicyByCompany } from '@/modules/data-protection/services/profile.service';
import { resolvePrivacyPortal } from '@/modules/data-protection/services/requests.service';

export const metadata: Metadata = { title: 'Política de privacidad', robots: { index: false, follow: false } };

/**
 * Política de privacidad de UNA empresa (art. 14 ter, Ley 21.719). La empresa sale SOLO del token del
 * portal de derechos; un enlace inválido o de una empresa suspendida responde 404. Lo que la empresa no
 * definió aparece como «No definido»: la página nunca inventa un dato.
 */
export default async function CompanyPrivacyPolicyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const portal = await resolvePrivacyPortal(token);
  if (!portal) notFound();
  const policy = await loadCompanyPolicyByCompany(portal.companyId, `${getAppUrl()}/derechos/${token}`);
  if (!policy) notFound();

  return (
    <LegalDocumentLayout
      eyebrow={policy.companyName}
      title="Política de privacidad"
      lastUpdated={`versión ${policy.version || 1}`}
      backHref={`/derechos/${token}`}
      backLabel="Ejercer mis derechos sobre mis datos"
    >
      {policy.sections.map((section) => (
        <section key={section.id}>
          <h2>{section.title}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {section.items && section.items.length > 0 && (
            <ul>
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </LegalDocumentLayout>
  );
}
