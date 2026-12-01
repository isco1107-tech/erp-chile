import type { SiiSubmissionStatus } from '@prisma/client';
import { isBoletaCode } from './codes';
import { buildSignedEnvioDte, signDte } from './envio';
import type { SigningCredentials } from './signature';
import type { SiiUploadResult } from './sii-client';

/**
 * Núcleo puro del envío de un DTE al SII: firma el documento (si aún no lo
 * está) y arma su sobre. Sin Prisma ni red, para probarlo completo.
 *
 * Un sobre por documento a propósito: el resultado que devuelve el SII por
 * Track ID es del sobre entero, y así el estado de cada factura es el suyo,
 * sin que un rechazo de otra la arrastre.
 */

export function isDsigSigned(xml: string): boolean {
  return /<Signature[\s>]/.test(xml);
}

/** Las boletas van al SII por otro canal (EnvioBOLETA), todavía no disponible. */
export function canSubmitBySiiCode(code: number): boolean {
  return !isBoletaCode(code);
}

export interface PrepareEnvioInput {
  /** `SalesDocument.signedXml` tal como está guardado (timbrado, con o sin firma). */
  storedXml: string;
  siiCode: number;
  folio: number;
  issuerRut: string;
  senderRut: string;
  resolutionDate: string;
  resolutionNumber: number;
  credentials: SigningCredentials;
  now: Date;
}

export interface PreparedEnvio {
  /** DTE firmado: se guarda una sola vez y no se vuelve a firmar en reintentos. */
  signedDteXml: string;
  /** `true` si se firmó ahora (hay que persistirlo antes de subir). */
  newlySigned: boolean;
  envioXml: string;
}

export function prepareEnvio(input: PrepareEnvioInput): PreparedEnvio {
  const newlySigned = !isDsigSigned(input.storedXml);
  const signedDteXml = newlySigned
    ? signDte(input.storedXml, `T${input.siiCode}F${input.folio}`, input.credentials)
    : input.storedXml;
  const envioXml = buildSignedEnvioDte(
    {
      issuerRut: input.issuerRut,
      senderRut: input.senderRut,
      resolutionDate: input.resolutionDate,
      resolutionNumber: input.resolutionNumber,
      documents: [{ signedXml: signedDteXml, siiCode: input.siiCode }],
      signedAt: input.now,
    },
    input.credentials
  );
  return { signedDteXml, newlySigned, envioXml };
}

/**
 * Estados del SOBRE en que el SII no llegó a recibir el documento: esquema,
 * firma o carátula del envío. El folio sigue sin usar ante el SII, así que el
 * documento vuelve a "pendiente" (sin Track ID) en vez de quedar rechazado.
 */
const ENVELOPE_REJECTIONS = new Set(['RSC', 'RFR', 'RCT']);

const ENVELOPE_REJECTION_TEXT: Record<string, string> = {
  RSC: 'El SII rechazó el envío por un error de formato (esquema)',
  RFR: 'El SII rechazó la firma del envío; revisa el certificado',
  RCT: 'El SII rechazó la carátula del envío; revisa la fecha y el número de resolución y que el titular del certificado esté autorizado',
};

export type DocumentStatusUpdate =
  | { kind: 'status'; status: SiiSubmissionStatus; detail: string | null }
  /** El sobre no entró: volver a pendiente, sin Track ID. */
  | { kind: 'back-to-pending'; detail: string };

/**
 * Estado del documento según la consulta del SII por Track ID. Un estado
 * repetido (`RPT`) no prueba nada sobre ESTE documento: queda "sin confirmar"
 * para que una persona lo revise en sii.cl.
 */
export function documentStatusFromUpload(result: SiiUploadResult): DocumentStatusUpdate {
  if (ENVELOPE_REJECTIONS.has(result.rawState)) {
    const base = ENVELOPE_REJECTION_TEXT[result.rawState] ?? 'El SII rechazó el envío';
    return { kind: 'back-to-pending', detail: `${result.rawState}: ${base}${result.detail ? ` (${result.detail})` : ''}` };
  }
  if (result.status === 'REPEATED') {
    return { kind: 'status', status: 'UNCONFIRMED', detail: 'El SII informó un envío repetido; revisa en sii.cl si tiene este documento' };
  }
  const detail = result.detail ? `${result.rawState}: ${result.detail}` : result.status === 'SENT' ? null : result.rawState;
  return { kind: 'status', status: result.status, detail };
}

/**
 * Ambiente del CAF con que se timbró el documento, leído del `<IDK>` que viaja
 * dentro del timbre: el SII entrega los CAF de certificación con IDK 100 y los
 * de producción con otro valor. Un documento timbrado con folios de pruebas no
 * se puede subir a producción ni al revés.
 */
export function cafEnvironmentOf(xml: string): 'certificacion' | 'produccion' | null {
  const idk = /<IDK>\s*(\d+)\s*<\/IDK>/.exec(xml)?.[1];
  if (!idk) return null;
  return idk === '100' ? 'certificacion' : 'produccion';
}
