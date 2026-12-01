-- Socios y Cobros: módulo nuevo y aditivo. No toca tablas ni datos existentes.
ALTER TABLE "CompanyFeatures" ADD COLUMN IF NOT EXISTS "hasMemberBilling" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "BillingPerson" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "rut" TEXT,
  "rutClean" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "notes" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "remindersEnabled" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BillingPerson_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BillingPerson_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "BillingPerson_companyId_rutClean_key" ON "BillingPerson"("companyId", "rutClean");
CREATE INDEX IF NOT EXISTS "BillingPerson_companyId_isActive_idx" ON "BillingPerson"("companyId", "isActive");

CREATE TABLE IF NOT EXISTS "BillingSubscription" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "personId" TEXT NOT NULL,
  "concept" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "dayOfMonth" INTEGER NOT NULL,
  "startsOn" TIMESTAMP(3) NOT NULL,
  "endsOn" TIMESTAMP(3),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BillingSubscription_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BillingSubscription_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BillingSubscription_personId_fkey" FOREIGN KEY ("personId") REFERENCES "BillingPerson"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "BillingSubscription_companyId_isActive_idx" ON "BillingSubscription"("companyId", "isActive");
CREATE INDEX IF NOT EXISTS "BillingSubscription_personId_idx" ON "BillingSubscription"("personId");

CREATE TABLE IF NOT EXISTS "BillingCharge" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "personId" TEXT NOT NULL,
  "subscriptionId" TEXT,
  "concept" TEXT NOT NULL,
  "installmentNo" INTEGER,
  "installmentCount" INTEGER,
  "amount" INTEGER NOT NULL,
  "dueDate" TIMESTAMP(3) NOT NULL,
  "paidAmount" INTEGER NOT NULL DEFAULT 0,
  "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
  "paidAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BillingCharge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BillingCharge_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BillingCharge_personId_fkey" FOREIGN KEY ("personId") REFERENCES "BillingPerson"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BillingCharge_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "BillingSubscription"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "BillingCharge_subscriptionId_dueDate_key" ON "BillingCharge"("subscriptionId", "dueDate");
CREATE INDEX IF NOT EXISTS "BillingCharge_companyId_paymentStatus_dueDate_idx" ON "BillingCharge"("companyId", "paymentStatus", "dueDate");
CREATE INDEX IF NOT EXISTS "BillingCharge_companyId_personId_idx" ON "BillingCharge"("companyId", "personId");

CREATE TABLE IF NOT EXISTS "BillingPayment" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "personId" TEXT NOT NULL,
  "chargeId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "method" "PaymentMethodType" NOT NULL DEFAULT 'TRANSFERENCIA',
  "paidOn" TIMESTAMP(3) NOT NULL,
  "note" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BillingPayment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BillingPayment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BillingPayment_personId_fkey" FOREIGN KEY ("personId") REFERENCES "BillingPerson"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BillingPayment_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "BillingCharge"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "BillingPayment_companyId_paidOn_idx" ON "BillingPayment"("companyId", "paidOn");
CREATE INDEX IF NOT EXISTS "BillingPayment_chargeId_idx" ON "BillingPayment"("chargeId");
CREATE INDEX IF NOT EXISTS "BillingPayment_personId_idx" ON "BillingPayment"("personId");

CREATE TABLE IF NOT EXISTS "BillingReminder" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "chargeId" TEXT NOT NULL,
  "stage" TEXT NOT NULL,
  "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BillingReminder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BillingReminder_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BillingReminder_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "BillingCharge"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "BillingReminder_chargeId_stage_key" ON "BillingReminder"("chargeId", "stage");
CREATE INDEX IF NOT EXISTS "BillingReminder_companyId_sentAt_idx" ON "BillingReminder"("companyId", "sentAt");

CREATE TABLE IF NOT EXISTS "BillingSettings" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "remindersEnabled" BOOLEAN NOT NULL DEFAULT true,
  "daysBefore" INTEGER NOT NULL DEFAULT 3,
  "remindOnDueDay" BOOLEAN NOT NULL DEFAULT true,
  "overdueEveryDays" INTEGER NOT NULL DEFAULT 7,
  "overdueMaxReminders" INTEGER NOT NULL DEFAULT 4,
  "paymentInstructions" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BillingSettings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BillingSettings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "BillingSettings_companyId_key" ON "BillingSettings"("companyId");
