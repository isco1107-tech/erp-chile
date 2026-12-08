/** Módulos contratados que generan actividades de tratamiento propias (ver `processing-activities.ts`). */
export const MODULE_BY_FLAG = {
  hasCandidates: 'candidates',
  hasPayroll: 'hr',
  hasTicketing: 'ticketing',
  hasPublicVoting: 'public-voting',
  hasInstallmentPlans: 'payment-plans',
  hasSponsorships: 'sponsorships',
  hasCustomerCare: 'customer-care',
  hasWebSites: 'web-sites',
  hasAcademy: 'academy',
  hasSalesPipeline: 'crm',
  hasMemberBilling: 'member-billing',
  hasEcommerce: 'ecommerce',
  hasProduction: 'production',
} as const;
