import { z } from 'zod';
import { PAGEANT_NATIVE_TEXT } from '@/lib/events/pageant-native-text';
import { hostEventProblem } from '@/lib/events/pageant-host-event';
import { isPlatformLogo } from '@/lib/events/pageant-logo';
import { pageantSiteDesignSchema } from '@/lib/events/pageant-site-design';
import { contactEmailField, contactWhatsappField, instagramHandleField } from '@/lib/events/pageant-contact';
import type { ProjectStatus } from '@prisma/client';
import { publicSlugProblem } from '@/lib/events/public-slug';
import { DIRECTOR_TITLES } from '@/lib/events/pageant-site';
import { pageantPaletteSchema } from '@/lib/events/pageant-palette';
import { pageantTypographySchema } from '@/lib/events/pageant-typography';
import { footerPartnersSchema } from '@/lib/events/pageant-partners';

/** Las columnas de monto son INT de PostgreSQL (32 bits): un valor mayor revienta al guardar en vez de avisar. */
const MAX_CLP_INT = 2_147_483_647;

export const PROJECT_STATUSES = ['PLANNING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNING: 'Planificación',
  IN_PROGRESS: 'En Curso',
  COMPLETED: 'Completado',
  CANCELLED: 'Cancelado',
};

export const projectCreateSchema = z.object({
  code: z.string().min(1, 'El código es obligatorio'),
  name: z.string().min(1, 'El nombre es obligatorio'),
  budgetedIncome: z.number().int('El presupuesto de ingresos debe ser un número entero').nonnegative('No puede ser negativo').max(MAX_CLP_INT, 'El presupuesto de ingresos no puede superar $2.147.483.647').default(0),
  budgetedExpense: z.number().int('El presupuesto de gastos debe ser un número entero').nonnegative('No puede ser negativo').max(MAX_CLP_INT, 'El presupuesto de gastos no puede superar $2.147.483.647').default(0),
  startDate: z.coerce.date('Fecha de inicio inválida'),
  endDate: z.coerce.date('Fecha de término inválida').optional(),
  status: z.enum(PROJECT_STATUSES).default('PLANNING'),
  notes: z.string().optional(),
  /** Fecha y hora de la gala final (cuenta regresiva, modo show). */
  galaDate: z.coerce.date('Fecha de gala inválida').nullable().optional(),
  venueName: z.string().trim().max(160).optional(),
  venueAddress: z.string().trim().max(300).optional(),
  /** WhatsApp del certamen para responder dudas (botón flotante del sitio y de la postulación). */
  publicWhatsapp: contactWhatsappField,
  /** Instagram del certamen (@usuario o enlace); vacío = sin dato. */
  instagramHandle: instagramHandleField,
  // Requisitos de inscripción (los marca la organización al crear el certamen).
  minCandidateAge: z.number().int('La edad mínima debe ser un número entero').min(1, 'La edad mínima debe ser al menos 1').max(99, 'La edad mínima no puede superar 99').optional(),
  requireChileanNationality: z.boolean().optional(),
  /** Comuna de la que debe ser oriunda o residente la postulante; vacío = no se exige (sin el dato, no se toca). */
  requiredOriginComuna: z
    .string()
    .trim()
    .max(80, 'Máximo 80 caracteres')
    .nullish()
    .transform((value) => (value === undefined ? undefined : value || null)),
  requireCandidateInstagram: z.boolean().optional(),
  requireCandidatePhoto: z.boolean().optional(),
  candidateFullProfile: z.boolean().optional(),
  /** Estatura mínima en cm (`null` = sin mínimo); solo rige con la ficha ampliada. */
  minCandidateHeightCm: z.number().int('La estatura mínima debe ser un número entero, en centímetros').min(100, 'La estatura mínima debe estar entre 100 y 230 cm').max(230, 'La estatura mínima debe estar entre 100 y 230 cm').nullable().optional(),
});

export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;

export const projectUpdateSchema = projectCreateSchema.partial();
export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;

// ---------------------------------------------------------------------------
// Micrositio público del certamen (`/certamen/{publicSlug}`)
// ---------------------------------------------------------------------------

export const PUBLIC_ACCENTS = ['gold', 'violet', 'rose', 'cyan', 'emerald', 'primavera'] as const;
export type PublicAccentKey = (typeof PUBLIC_ACCENTS)[number];

export const PUBLIC_ACCENT_LABELS: Record<PublicAccentKey, string> = {
  gold: 'Dorado',
  violet: 'Violeta',
  rose: 'Rosa',
  cyan: 'Turquesa',
  emerald: 'Esmeralda',
  primavera: 'Primavera (verde, dorado y rosado)',
};

/** Muestras de color de los acentos del sistema público (los mismos de `PublicShell`). Compartido entre el formulario del sitio y el generador de afiches. */
export const PUBLIC_ACCENT_SWATCH: Record<PublicAccentKey, string> = {
  gold: 'linear-gradient(135deg, #e7cd97, #a8823f)',
  violet: 'linear-gradient(135deg, #b39bff, #6d28d9)',
  rose: 'linear-gradient(135deg, #fda4b4, #be123c)',
  cyan: 'linear-gradient(135deg, #67e8f9, #0e7490)',
  emerald: 'linear-gradient(135deg, #6ee7b7, #047857)',
  primavera: 'linear-gradient(135deg, #f4a3c4 0%, #ead39a 48%, #1f5a3c 100%)',
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : null));

export const projectPublicSiteSchema = z
  .object({
    publicSlug: z
      .string()
      .trim()
      .toLowerCase()
      .optional()
      .transform((value) => (value ? value : null)),
    publicSiteEnabled: z.boolean(),
    publicSiteDesign: pageantSiteDesignSchema.optional(),
    publicTagline: optionalText(PAGEANT_NATIVE_TEXT.publicTagline.max),
    publicDescription: optionalText(PAGEANT_NATIVE_TEXT.publicDescription.max),
    coverImageUrl: z
      .string()
      .trim()
      .url('La imagen de portada no es una URL válida')
      .max(1000)
      .optional()
      .or(z.literal(''))
      .transform((value) => (value ? value : null)),
    publicAccent: z.enum(PUBLIC_ACCENTS).default('gold'),
    // Paleta de tres colores (fondo, acento y destaque) detectada de la portada o elegida a mano; vacía = vale el acento.
    publicPalette: pageantPaletteSchema,
    // Tipografía por familia y por bloque de texto (vacío = la de fábrica).
    publicTypography: pageantTypographySchema.default({}),
    // Logos del pie de página con su enlace (vacío = sin logos).
    footerPartners: footerPartnersSchema.default({ title: null, items: [] }),
    instagramHandle: instagramHandleField,
    publicContactEmail: contactEmailField,
    publicWhatsapp: contactWhatsappField,
    showCandidatesPublic: z.boolean(),
    showSponsorsPublic: z.boolean(),
    showVoteRankingPublic: z.boolean(),
    showResultsPublic: z.boolean(),
    sponsorLeadFormEnabled: z.boolean(),
    // "Conoce al Director" (sin nombre, la sección no aparece).
    directorName: optionalText(PAGEANT_NATIVE_TEXT.directorName.max),
    directorTitle: z
      .enum(DIRECTOR_TITLES, 'Elige Director o Directora')
      .nullish()
      .transform((value) => value ?? null),
    directorRole: optionalText(PAGEANT_NATIVE_TEXT.directorRole.max),
    directorBio: optionalText(PAGEANT_NATIVE_TEXT.directorBio.max),
    directorPhotoUrl: z
      .string()
      .trim()
      .url('La foto del director no es una URL válida')
      .max(1000)
      .optional()
      .or(z.literal(''))
      .transform((value) => (value ? value : null)),
    // Un logro por ítem; se ignoran líneas vacías o repetidas antes de contar el máximo.
    // Logo de la pestaña del navegador (favicon). Vacío = el de la plataforma.
    faviconUrl: z
      .string()
      .trim()
      .max(1000)
      .refine((value) => !value || isPlatformLogo(value) || z.url().safeParse(value).success, 'El logo de la pestaña no es una URL válida')
      .optional()
      .or(z.literal(''))
      .transform((value) => (value ? value : null)),
    directorHighlights: z.preprocess(
      (value) => (Array.isArray(value) ? [...new Set(value.map((item) => (typeof item === 'string' ? item.trim() : item)).filter((item) => item !== ''))] : value),
      z.array(z.string().max(200, 'Cada logro de la trayectoria tiene un máximo de 200 caracteres')).max(40, 'Máximo 40 logros en la trayectoria').default([])
    ),
    sponsorExclusivityNote: optionalText(PAGEANT_NATIVE_TEXT.sponsorExclusivityNote.max),
  })
  .superRefine((data, ctx) => {
    if (data.publicSlug) {
      const problem = publicSlugProblem(data.publicSlug);
      if (problem) ctx.addIssue({ code: 'custom', message: problem, path: ['publicSlug'] });
    }
    const hostProblem = data.publicSiteDesign ? hostEventProblem(data.publicSiteDesign.hostEvent) : null;
    if (hostProblem) ctx.addIssue({ code: 'custom', message: `Evento anfitrión: ${hostProblem}`, path: ['publicSiteDesign', 'hostEvent'] });
    if (data.publicSiteEnabled && !data.publicSlug) {
      ctx.addIssue({ code: 'custom', message: 'Para publicar el sitio define su dirección', path: ['publicSlug'] });
    }
  });

export type ProjectPublicSiteInput = z.infer<typeof projectPublicSiteSchema>;

// ---------------------------------------------------------------------------
// Salón de la fama: ganadoras de ediciones anteriores (`PastWinner`)
// ---------------------------------------------------------------------------

/** Máximo de fotos por certamen: una galería más larga deja de ser un "salón de la fama" y pesa en el teléfono. */
export const MAX_PAST_WINNERS = 24;

/** Sugerencias para el título del pie de foto; el campo es libre (cada franquicia tiene sus propias coronas). */
export const PAST_WINNER_TITLE_SUGGESTIONS = ['Ganadora', 'Virreina', 'Segunda virreina', 'Finalista', 'Reina de la Simpatía', 'Miss Fotogenia', 'Miss Elegancia'] as const;

export const pastWinnerSchema = z.object({
  name: z.string().trim().min(1, 'Escribe el nombre de la ganadora').max(120, 'El nombre admite hasta 120 caracteres'),
  title: z
    .string()
    .trim()
    .max(60, 'El título admite hasta 60 caracteres')
    .optional()
    .transform((value) => (value ? value : 'Ganadora')),
  year: z
    .number()
    .int('El año debe ser un número entero')
    .min(1950, 'El año debe ser 1950 o posterior')
    .max(new Date().getFullYear() + 1, 'El año no puede ser futuro')
    .nullish()
    .transform((value) => value ?? null),
  note: optionalText(160),
  /** Reciente: foto completa. Todas las marcadas llevan el mismo formato; las demás van al carrusel de ediciones anteriores. */
  featured: z.boolean().default(false),
  photoUrl: z.string().trim().url('La foto no es una URL válida').max(1000),
});

export type PastWinnerInput = z.infer<typeof pastWinnerSchema>;
