/**
 * Envío de DTE al SII con el certificado de cada empresa: guardado cifrado del
 * certificado, firma única del DTE, reserva contra envíos dobles, aislamiento
 * por empresa y traducción del resultado del SII. La red y la base van
 * simuladas; las firmas se verifican de verdad con xml-crypto.
 */
import crypto from 'crypto';
import forge from 'node-forge';
import { DOMParser } from '@xmldom/xmldom';
import { SignedXml } from 'xml-crypto';

process.env.DTE_ENCRYPTION_KEY = 'llave-de-prueba-para-el-cifrado-de-dte-0123456789';

const mockPrisma = {
  $transaction: jest.fn(),
  dteCertificate: { findFirst: jest.fn(), findFirstOrThrow: jest.fn(), updateMany: jest.fn(), create: jest.fn() },
  companySettings: { findFirst: jest.fn(), findMany: jest.fn(), upsert: jest.fn() },
  company: { findFirst: jest.fn() },
  salesDocument: { findFirst: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() },
};
jest.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
jest.mock('@/lib/observability', () => ({ captureException: jest.fn(), captureMessage: jest.fn(), logger: { info: jest.fn(), warn: jest.fn() } }));

import { parseCaf } from '@/lib/chile/dte/caf';
import { buildDte } from '@/lib/chile/dte/document';
import { loadPkcs12 } from '@/lib/chile/dte/certificate';
import { decryptCafXml, decryptCertificateKey, encryptCertificateKey } from '@/lib/chile/dte/crypto';
import type { FetchLike } from '@/lib/chile/dte/sii-client';
import { cafEnvironmentOf, documentStatusFromUpload, isDsigSigned, prepareEnvio } from '@/lib/chile/dte/submission';
import { isSiiSubmissionInProgress, isSubmittedToSii, SII_SUBMIT_CLAIM_TTL_MS } from '@/modules/sales/cancellation';
import { siiConfigSchema } from '@/modules/dte/schema';
import { missingForSubmission, uploadCertificate, SiiSetupError, type SubmissionContext } from '@/modules/dte/services/certificate.service';
import {
  autoSubmitAfterIssue,
  refreshSalesDocumentStatus,
  SiiSession,
  SiiSubmissionError,
  resolveUnconfirmedSubmission,
  submitSalesDocument,
  syncSiiSubmissions,
} from '@/modules/dte/services/sii-submission.service';

const CO = 'empresa-1';
const COMPANY_RUT = '76.192.083-9';
const HOLDER_RUT = '12345678-5';
const PASSWORD = 'clave-del-pfx';

function makePfx(options: { rutInSan?: boolean; notAfter?: Date } = {}): Buffer {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const forgeKey = forge.pki.privateKeyFromPem(privateKey.export({ type: 'pkcs1', format: 'pem' }).toString());
  const cert = forge.pki.createCertificate();
  cert.publicKey = forge.pki.publicKeyFromPem(publicKey.export({ type: 'spki', format: 'pem' }).toString());
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date('2026-01-01T00:00:00Z');
  cert.validity.notAfter = options.notAfter ?? new Date('2030-01-01T00:00:00Z');
  cert.setSubject([{ name: 'commonName', value: 'JUANA PÉREZ SOTO' }]);
  cert.setIssuer([{ name: 'commonName', value: 'CERTIFICADORA DE PRUEBA' }]);
  if (options.rutInSan !== false) {
    const { asn1 } = forge;
    const san = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
      asn1.create(asn1.Class.CONTEXT_SPECIFIC, 0, true, [
        asn1.create(asn1.Class.UNIVERSAL, asn1.Type.OID, false, asn1.oidToDer('1.3.6.1.4.1.8321.1').getBytes()),
        asn1.create(asn1.Class.CONTEXT_SPECIFIC, 0, true, [asn1.create(asn1.Class.UNIVERSAL, asn1.Type.IA5STRING, false, HOLDER_RUT)]),
      ]),
    ]);
    cert.setExtensions([{ id: '2.5.29.17', value: asn1.toDer(san).getBytes() }]);
  }
  cert.sign(forgeKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(forgeKey, [cert], PASSWORD, { algorithm: '3des' });
  return Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary');
}

const PFX = makePfx();
const CERT = loadPkcs12(PFX, PASSWORD);

const { privateKey: cafKey, publicKey: cafPub } = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 });
const CAF = parseCaf(
  `<AUTORIZACION><CAF version="1.0"><DA><RE>76192083-9</RE><RS>EMPRESA DEMO SPA</RS><TD>33</TD><RNG><D>1</D><H>100</H></RNG><FA>2026-01-15</FA><RSAPK><M>abc</M><E>Aw==</E></RSAPK><IDK>100</IDK></DA><FRMA algoritmo="SHA1withRSA">FIRMA==</FRMA></CAF><RSASK>${cafKey.export({ type: 'pkcs1', format: 'pem' })}</RSASK><RSAPUBK>${cafPub.export({ type: 'spki', format: 'pem' })}</RSAPUBK></AUTORIZACION>`
);

function stampedXml(folio: number): string {
  return buildDte({
    siiCode: 33,
    folio,
    issueDate: new Date('2026-11-30T14:30:00Z'),
    paymentMode: 1,
    issuer: { rut: COMPANY_RUT, businessName: 'EMPRESA DEMO SPA', giro: 'Comercio', actividadEconomicaCodigo: '620200', address: 'Av. Uno 1', comuna: 'Providencia', ciudad: 'Santiago' },
    receiver: { rut: '77777777-7', businessName: 'CLIENTE SPA', giro: 'Comercio', address: 'Calle 2', comuna: 'Ñuñoa', ciudad: 'Santiago' },
    lines: [{ description: 'Servicio', quantity: 1, unitPrice: 100000, lineTotal: 100000, isExempt: false }],
    totals: { netAmount: 100000, exemptAmount: 0, ivaAmount: 19000, totalAmount: 119000 },
    cafBlockXml: CAF.cafBlockXml,
    privateKeyPem: CAF.privateKeyPem,
  }).xml;
}

/**
 * Verifica las firmas del XML desde `from`. El DTE se verifica suelto (así lo
 * hace el SII); dentro del sobre solo vale la del SetDTE, que es la última.
 */
function verifyAll(xml: string, from = 0): number {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const signatures = doc.getElementsByTagNameNS('http://www.w3.org/2000/09/xmldsig#', 'Signature');
  for (let i = from; i < signatures.length; i += 1) {
    const verifier = new SignedXml({ publicCert: CERT.certificatePem });
    verifier.loadSignature(signatures[i] as unknown as Node);
    if (!verifier.checkSignature(xml)) throw new Error(`Firma ${i} inválida`);
  }
  return signatures.length;
}

function soap(operation: string, inner: string): string {
  const escaped = inner.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<?xml version="1.0"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><ns1:${operation}Response xmlns:ns1="http://DefaultNamespace"><ns1:${operation}Return>${escaped}</ns1:${operation}Return></ns1:${operation}Response></soapenv:Body></soapenv:Envelope>`;
}
const siiAnswer = (body: string, state = '00') =>
  `<SII:RESPUESTA xmlns:SII="http://www.sii.cl/XMLSchema"><SII:RESP_BODY>${body}</SII:RESP_BODY><SII:RESP_HDR><ESTADO>${state}</ESTADO></SII:RESP_HDR></SII:RESPUESTA>`;

const CONTEXT: SubmissionContext = {
  environment: 'certificacion',
  companyRut: COMPANY_RUT,
  senderRut: HOLDER_RUT,
  resolutionDate: '2026-01-15',
  resolutionNumber: 0,
  autoSend: true,
  credentials: CERT,
};

/** SII simulado: semilla, token, subida y consulta. Guarda lo que se le subió. */
function fakeSii(options: { upload?: string; estado?: string } = {}) {
  const uploads: string[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    if (url.endsWith('CrSeed.jws')) return new Response(soap('getSeed', siiAnswer('<SEMILLA>0123</SEMILLA>')));
    if (url.endsWith('GetTokenFromSeed.jws')) return new Response(soap('getToken', siiAnswer('<TOKEN>TK1</TOKEN>')));
    if (url.endsWith('DTEUpload')) {
      const file = (init?.body as FormData).get('archivo') as Blob;
      uploads.push(Buffer.from(await file.arrayBuffer()).toString('latin1'));
      return new Response(options.upload ?? '<RECEPCIONDTE><STATUS>0</STATUS><TRACKID>4455</TRACKID></RECEPCIONDTE>');
    }
    if (url.endsWith('QueryEstUp.jws')) return new Response(soap('getEstUp', options.estado ?? siiAnswer('<ACEPTADOS>1</ACEPTADOS>', 'EPR')));
    throw new Error(`URL inesperada ${url}`);
  };
  return { fetchImpl, uploads };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.salesDocument.updateMany.mockResolvedValue({ count: 1 });
});

describe('Cifrado del certificado', () => {
  it('la llave se guarda cifrada y se recupera igual', () => {
    const stored = encryptCertificateKey(CERT.privateKeyPem);
    expect(stored).not.toContain('PRIVATE KEY');
    expect(decryptCertificateKey(stored)).toBe(CERT.privateKeyPem);
  });

  it('usa una llave distinta a la del CAF (separación de dominio)', () => {
    expect(() => decryptCafXml(encryptCertificateKey('secreto'))).toThrow();
  });
});

describe('Carga del certificado', () => {
  beforeEach(() => {
    mockPrisma.$transaction.mockImplementation((fn: (tx: typeof mockPrisma) => unknown) => fn(mockPrisma));
    mockPrisma.dteCertificate.findFirst.mockResolvedValue(null);
    mockPrisma.dteCertificate.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.dteCertificate.create.mockResolvedValue({ id: 'cert-1' });
    mockPrisma.dteCertificate.findFirstOrThrow.mockResolvedValue({
      id: 'cert-1', holderRut: HOLDER_RUT, holderName: CERT.holderName, issuerName: CERT.issuerName,
      notBefore: CERT.notBefore, notAfter: CERT.notAfter, fingerprintSha1: CERT.fingerprintSha1, createdAt: new Date(),
    });
  });

  it('guarda la llave cifrada, nunca el archivo ni la contraseña, y revoca el anterior de ESA empresa', async () => {
    await uploadCertificate(CO, 'user-1', { pfx: PFX, password: PASSWORD });
    expect(mockPrisma.dteCertificate.updateMany).toHaveBeenCalledWith({ where: { companyId: CO, revokedAt: null }, data: { revokedAt: expect.any(Date) } });
    const data = mockPrisma.dteCertificate.create.mock.calls[0][0].data;
    expect(data.companyId).toBe(CO);
    expect(data.holderRut).toBe(HOLDER_RUT);
    expect(JSON.stringify(data)).not.toContain('PRIVATE KEY');
    expect(JSON.stringify(data)).not.toContain(PASSWORD);
    expect(decryptCertificateKey(data.encryptedPrivateKey)).toBe(CERT.privateKeyPem);
  });

  it('contraseña incorrecta: error para el usuario y nada guardado', async () => {
    await expect(uploadCertificate(CO, 'user-1', { pfx: PFX, password: 'otra' })).rejects.toThrow(SiiSetupError);
    expect(mockPrisma.dteCertificate.create).not.toHaveBeenCalled();
  });

  it('sin RUT en el certificado exige escribirlo; uno distinto al del certificado se rechaza', async () => {
    const sinRut = makePfx({ rutInSan: false });
    await expect(uploadCertificate(CO, 'u', { pfx: sinRut, password: PASSWORD })).rejects.toThrow(/escríbelo/);
    await expect(uploadCertificate(CO, 'u', { pfx: sinRut, password: PASSWORD, holderRut: '12.345.678-5' })).resolves.toBeDefined();
    await expect(uploadCertificate(CO, 'u', { pfx: PFX, password: PASSWORD, holderRut: '11.111.111-1' })).rejects.toThrow(/es de 12345678-5/);
  });

  it('un certificado vencido no se acepta', async () => {
    const vencido = makePfx({ notAfter: new Date('2026-02-01T00:00:00Z') });
    await expect(uploadCertificate(CO, 'u', { pfx: vencido, password: PASSWORD })).rejects.toThrow(/vencido/);
  });
});

describe('Configuración', () => {
  const certificate = { notBefore: new Date('2026-01-01'), notAfter: new Date('2030-01-01') };
  const ready = { environment: 'CERTIFICACION' as const, resolutionDate: '2026-01-15', resolutionNumber: 0, autoSend: false };

  it('dice exactamente qué falta para enviar', () => {
    expect(missingForSubmission({ certificate: null, environment: null, resolutionDate: null, resolutionNumber: null, autoSend: false })).toHaveLength(3);
    expect(missingForSubmission({ certificate: { ...certificate, id: 'c', holderRut: '', holderName: '', issuerName: '', fingerprintSha1: '', isCurrent: true, createdAt: new Date() }, ...ready })).toEqual([]);
    expect(missingForSubmission({ certificate: { ...certificate, id: 'c', holderRut: '', holderName: '', issuerName: '', fingerprintSha1: '', isCurrent: false, createdAt: new Date() }, ...ready }, new Date('2031-01-01'))[0]).toMatch(/vencido/);
  });

  it('valida ambiente, fecha y número de resolución', () => {
    expect(siiConfigSchema.safeParse(ready).success).toBe(true);
    expect(siiConfigSchema.safeParse({ ...ready, resolutionDate: '2026-02-30' }).success).toBe(false);
    expect(siiConfigSchema.safeParse({ ...ready, environment: 'PRODUCCION', resolutionNumber: 0 }).success).toBe(false);
    expect(siiConfigSchema.safeParse({ ...ready, environment: 'PRODUCCION', resolutionNumber: 80 }).success).toBe(true);
    expect(siiConfigSchema.safeParse({ ...ready, environment: 'OTRO' }).success).toBe(false);
    expect(siiConfigSchema.safeParse({ ...ready, resolutionNumber: 12 }).success).toBe(false);
  });
});

describe('Preparación del envío (puro)', () => {
  const base = { siiCode: 33, folio: 7, issuerRut: COMPANY_RUT, senderRut: HOLDER_RUT, resolutionDate: '2026-01-15', resolutionNumber: 0, credentials: CERT, now: new Date('2026-11-30T15:00:00Z') };

  it('firma el DTE timbrado y el sobre, y ambas firmas verifican', () => {
    const prepared = prepareEnvio({ ...base, storedXml: stampedXml(7) });
    expect(prepared.newlySigned).toBe(true);
    expect(isDsigSigned(prepared.signedDteXml)).toBe(true);
    expect(verifyAll(prepared.signedDteXml)).toBe(1);
    expect(verifyAll(prepared.envioXml, 1)).toBe(2);
  });

  it('un DTE ya firmado no se vuelve a firmar: los reintentos llevan los mismos bytes', () => {
    const first = prepareEnvio({ ...base, storedXml: stampedXml(7) });
    const retry = prepareEnvio({ ...base, storedXml: first.signedDteXml, now: new Date('2026-12-01T10:00:00Z') });
    expect(retry.newlySigned).toBe(false);
    expect(retry.signedDteXml).toBe(first.signedDteXml);
    expect(retry.envioXml).toContain(first.signedDteXml.replace(/^\s*<\?xml[^>]*\?>\s*/, ''));
  });

  it('traduce la respuesta del SII al estado del documento', () => {
    expect(documentStatusFromUpload({ status: 'ACCEPTED', rawState: 'EPR', detail: null })).toEqual({ kind: 'status', status: 'ACCEPTED', detail: 'EPR' });
    expect(documentStatusFromUpload({ status: 'REJECTED', rawState: 'RCH', detail: 'DTE rechazado' })).toEqual({ kind: 'status', status: 'REJECTED', detail: 'RCH: DTE rechazado' });
    expect(documentStatusFromUpload({ status: 'SENT', rawState: 'REC', detail: null })).toEqual({ kind: 'status', status: 'SENT', detail: null });
    expect(documentStatusFromUpload({ status: 'REPEATED', rawState: 'RPT', detail: null })).toMatchObject({ kind: 'status', status: 'UNCONFIRMED' });
  });

  it('un rechazo del SOBRE (esquema, firma, carátula) no es un rechazo del documento: vuelve a pendiente', () => {
    for (const state of ['RSC', 'RFR', 'RCT']) {
      expect(documentStatusFromUpload({ status: 'REJECTED', rawState: state, detail: null })).toMatchObject({ kind: 'back-to-pending' });
    }
  });

  it('lee el ambiente del CAF desde el timbre (IDK 100 = certificación)', () => {
    expect(cafEnvironmentOf(stampedXml(7))).toBe('certificacion');
    expect(cafEnvironmentOf('<TED><IDK>300</IDK></TED>')).toBe('produccion');
    expect(cafEnvironmentOf('<DTE/>')).toBeNull();
  });
});

describe('Anulación mientras se envía', () => {
  it('una reserva viva bloquea la anulación; una vencida no', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    expect(isSiiSubmissionInProgress({ siiSubmitClaimedAt: new Date(now.getTime() - 60_000) }, now)).toBe(true);
    expect(isSiiSubmissionInProgress({ siiSubmitClaimedAt: new Date(now.getTime() - SII_SUBMIT_CLAIM_TTL_MS - 1) }, now)).toBe(false);
    expect(isSiiSubmissionInProgress({ siiSubmitClaimedAt: null }, now)).toBe(false);
  });

  it('un envío sin confirmar cuenta como enviado: no se anula', () => {
    expect(isSubmittedToSii({ siiStatus: 'UNCONFIRMED', siiTrackId: null })).toBe(true);
  });
});

describe('Envío de un documento', () => {
  const pendingDoc = (overrides: Record<string, unknown> = {}) => ({
    id: 'doc-1', dteType: 'FACTURA_33', folio: 7, status: 'ISSUED', signedXml: stampedXml(7), siiStatus: 'PENDING', siiTrackId: null, ...overrides,
  });

  it('firma una vez, guarda la firma ANTES de subir y registra el Track ID, siempre filtrando por empresa', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue(pendingDoc());
    const sii = fakeSii();
    const outcome = await submitSalesDocument(CO, 'doc-1', new SiiSession(CONTEXT, sii.fetchImpl));

    expect(outcome).toEqual({ status: 'SENT', trackId: '4455', detail: null });
    expect(mockPrisma.salesDocument.findFirst.mock.calls[0][0].where).toEqual({ id: 'doc-1', companyId: CO });
    const updates = mockPrisma.salesDocument.updateMany.mock.calls.map((call) => call[0]);
    expect(updates.every((u) => u.where.companyId === CO)).toBe(true);
    expect(updates[0].where).toMatchObject({ status: 'ISSUED', siiStatus: 'PENDING', siiTrackId: null });
    expect(updates[0].data).toEqual({ siiSubmitClaimedAt: expect.any(Date), siiSubmitAttempts: { increment: 1 } });
    expect(updates[1].data.signedXml).toContain('<Signature');
    expect(updates[2].data).toMatchObject({ siiTrackId: '4455', siiStatus: 'SENT', siiSubmitClaimedAt: null });
    expect(sii.uploads).toHaveLength(1);
    expect(sii.uploads[0]).toContain('<RutEnvia>12345678-5</RutEnvia>');
  });

  it('si otro proceso ya lo está enviando, no lo sube dos veces', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue(pendingDoc());
    mockPrisma.salesDocument.updateMany.mockResolvedValueOnce({ count: 0 });
    const sii = fakeSii();
    await expect(submitSalesDocument(CO, 'doc-1', new SiiSession(CONTEXT, sii.fetchImpl))).rejects.toThrow(/ya se está enviando/);
    expect(sii.uploads).toHaveLength(0);
  });

  it('un rechazo de la subida libera la reserva y deja la glosa en el documento', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue(pendingDoc());
    const sii = fakeSii({ upload: '<RECEPCIONDTE><STATUS>1</STATUS></RECEPCIONDTE>' });
    await expect(submitSalesDocument(CO, 'doc-1', new SiiSession(CONTEXT, sii.fetchImpl))).rejects.toThrow(/no tiene permiso/);
    const last = mockPrisma.salesDocument.updateMany.mock.calls.at(-1)?.[0];
    expect(last.where).toEqual({ id: 'doc-1', companyId: CO });
    expect(last.data).toEqual({ siiSubmitClaimedAt: null, siiStatusDetail: expect.stringMatching(/no tiene permiso/) });
  });

  it('si la subida se corta sin respuesta, queda SIN CONFIRMAR (nunca vuelve a pendiente para reenviarse)', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue(pendingDoc());
    const sii = fakeSii();
    const cut: FetchLike = async (url, init) => {
      if (url.endsWith('DTEUpload')) throw new TypeError('socket hang up');
      return sii.fetchImpl(url, init);
    };
    await expect(submitSalesDocument(CO, 'doc-1', new SiiSession(CONTEXT, cut))).rejects.toThrow(/no sabemos si recibió/);
    const last = mockPrisma.salesDocument.updateMany.mock.calls.at(-1)?.[0];
    expect(last.where).toEqual({ id: 'doc-1', companyId: CO });
    expect(last.data).toMatchObject({ siiStatus: 'UNCONFIRMED', siiSubmitClaimedAt: null });
  });

  it('si falla ANTES de subir (token), vuelve a pendiente: el SII no lo recibió', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue(pendingDoc());
    const noToken: FetchLike = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(submitSalesDocument(CO, 'doc-1', new SiiSession(CONTEXT, noToken))).rejects.toThrow(/No se pudo conectar/);
    const last = mockPrisma.salesDocument.updateMany.mock.calls.at(-1)?.[0];
    expect(last.data).not.toHaveProperty('siiStatus');
    expect(last.data.siiSubmitClaimedAt).toBeNull();
  });

  it('no sube a producción un documento timbrado con folios de certificación', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue(pendingDoc());
    const sii = fakeSii();
    await expect(submitSalesDocument(CO, 'doc-1', new SiiSession({ ...CONTEXT, environment: 'produccion' }, sii.fetchImpl))).rejects.toThrow(/folios de certificación/);
    expect(mockPrisma.salesDocument.updateMany).not.toHaveBeenCalled();
    expect(sii.uploads).toHaveLength(0);
  });

  it('un envío sin confirmar no se reenvía', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue(pendingDoc({ siiStatus: 'UNCONFIRMED' }));
    await expect(submitSalesDocument(CO, 'doc-1', new SiiSession(CONTEXT, fakeSii().fetchImpl))).rejects.toThrow(/sii.cl/);
  });

  it.each([
    [{ dteType: 'BOLETA_39' }, /boletas/],
    [{ status: 'DRAFT' }, /emitidos/],
    [{ dteType: 'COTIZACION' }, /no es tributario/],
    [{ signedXml: null }, /sin folio autorizado/],
    [{ siiStatus: 'SENT', siiTrackId: '1' }, /ya fue enviado/],
    [{ siiStatus: 'REJECTED', siiTrackId: '1' }, /ya fue enviado/],
  ])('no envía lo que no corresponde (%o)', async (overrides, message) => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue(pendingDoc(overrides));
    await expect(submitSalesDocument(CO, 'doc-1', new SiiSession(CONTEXT, fakeSii().fetchImpl))).rejects.toThrow(message);
    expect(mockPrisma.salesDocument.updateMany).not.toHaveBeenCalled();
  });

  it('un documento de otra empresa no existe para esta', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue(null);
    await expect(submitSalesDocument(CO, 'doc-de-otra', new SiiSession(CONTEXT, fakeSii().fetchImpl))).rejects.toThrow(SiiSubmissionError);
  });
});

describe('Consulta de estado', () => {
  it('guarda el resultado del SII', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue({ id: 'doc-1', siiTrackId: '4455', siiStatus: 'SENT', siiStatusDetail: null, siiStatusAt: new Date(0), updatedAt: new Date(0) });
    const outcome = await refreshSalesDocumentStatus(CO, 'doc-1', new SiiSession(CONTEXT, fakeSii().fetchImpl));
    expect(outcome.status).toBe('ACCEPTED');
    expect(mockPrisma.salesDocument.updateMany).toHaveBeenCalledWith({
      where: { id: 'doc-1', companyId: CO, siiTrackId: '4455' },
      data: { siiStatus: 'ACCEPTED', siiStatusAt: expect.any(Date), siiStatusDetail: 'EPR' },
    });
  });

  it('un rechazo de carátula devuelve el documento a pendiente, sin Track ID', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue({ id: 'doc-1', siiTrackId: '4455', siiStatus: 'SENT', siiStatusDetail: null, siiStatusAt: new Date(0), updatedAt: new Date(0) });
    const outcome = await refreshSalesDocumentStatus(CO, 'doc-1', new SiiSession(CONTEXT, fakeSii({ estado: siiAnswer('<GLOSA>Error en caratula</GLOSA>', 'RCT') }).fetchImpl));
    expect(outcome.status).toBe('PENDING');
    expect(mockPrisma.salesDocument.updateMany.mock.calls[0][0].data).toMatchObject({ siiStatus: 'PENDING', siiTrackId: null });
  });

  it('no vuelve a preguntar al SII por el mismo documento antes de un minuto', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue({ id: 'doc-1', siiTrackId: '4455', siiStatus: 'SENT', siiStatusDetail: null, siiStatusAt: new Date(), updatedAt: new Date() });
    const fetchImpl = jest.fn() as unknown as FetchLike;
    await refreshSalesDocumentStatus(CO, 'doc-1', new SiiSession(CONTEXT, fetchImpl));
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('un estado definitivo no se vuelve a consultar', async () => {
    mockPrisma.salesDocument.findFirst.mockResolvedValue({ id: 'doc-1', siiTrackId: '4455', siiStatus: 'ACCEPTED', siiStatusDetail: null });
    const fetchImpl = jest.fn() as unknown as FetchLike;
    await expect(refreshSalesDocumentStatus(CO, 'doc-1', new SiiSession(CONTEXT, fetchImpl))).resolves.toMatchObject({ status: 'ACCEPTED' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('Envío automático al emitir', () => {
  it('sin envío automático no toca nada', async () => {
    mockPrisma.companySettings.findFirst.mockResolvedValue({ siiAutoSend: false, siiEnvironment: 'CERTIFICACION' });
    await autoSubmitAfterIssue(CO, 'doc-1');
    expect(mockPrisma.salesDocument.findFirst).not.toHaveBeenCalled();
  });

  it('nunca lanza: la venta ya está hecha', async () => {
    mockPrisma.companySettings.findFirst.mockRejectedValue(new Error('base caída'));
    await expect(autoSubmitAfterIssue(CO, 'doc-1')).resolves.toBeUndefined();
  });
});

describe('Envío sin confirmar: revisión manual', () => {
  it('solo cambia documentos sin confirmar de ESA empresa y deja constancia de quién revisó', async () => {
    mockPrisma.salesDocument.updateMany.mockResolvedValue({ count: 1 });
    const outcome = await resolveUnconfirmedSubmission(CO, 'doc-1', 'NOT_IN_SII', 'contador@empresa.cl');
    expect(outcome.status).toBe('PENDING');
    const call = mockPrisma.salesDocument.updateMany.mock.calls[0][0];
    expect(call.where).toEqual({ id: 'doc-1', companyId: CO, siiStatus: 'UNCONFIRMED' });
    expect(call.data.siiStatusDetail).toContain('contador@empresa.cl');
  });

  it('un documento que no está sin confirmar no se toca', async () => {
    mockPrisma.salesDocument.updateMany.mockResolvedValue({ count: 0 });
    await expect(resolveUnconfirmedSubmission(CO, 'doc-1', 'IN_SII', 'x@y.cl')).rejects.toThrow(/no está pendiente/);
  });
});

describe('Cron', () => {
  it('solo toma empresas con facturación encendida, certificado vigente y operando', async () => {
    mockPrisma.companySettings.findMany.mockResolvedValue([]);
    await syncSiiSubmissions();
    expect(mockPrisma.companySettings.findMany.mock.calls[0][0].where).toEqual({
      siiEnvironment: { not: null },
      company: { status: { in: ['ACTIVE', 'TRIAL'] }, features: { hasDteBilling: true }, dteCertificates: { some: { revokedAt: null } } },
    });
  });

  it('se detiene al agotar su tiempo, antes de tomar otra empresa', async () => {
    mockPrisma.companySettings.findMany.mockResolvedValue([{ companyId: 'a', siiAutoSend: true }]);
    let t = 0;
    const summary = await syncSiiSubmissions({ budgetMs: 10, now: () => (t += 20) });
    expect(summary).toMatchObject({ companies: 0, truncated: true });
  });
});
