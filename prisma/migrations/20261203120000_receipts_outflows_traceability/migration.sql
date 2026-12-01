-- Comprobante de pago, egresos de Tesorería y trazabilidad del dinero. Aditiva e idempotente.

DO $$ BEGIN
  CREATE TYPE "TreasuryOutflowKind" AS ENUM ('EXPENSE', 'TRANSFER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "TreasuryOutflowStatus" AS ENUM ('ACTIVE', 'VOIDED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "BillingPayment" ADD COLUMN IF NOT EXISTS     "bankAccountId" TEXT,
ADD COLUMN IF NOT EXISTS     "operationRef" TEXT,
ADD COLUMN IF NOT EXISTS     "receiptNo" INTEGER;

ALTER TABLE "BillingSettings" ADD COLUMN IF NOT EXISTS     "nextReceiptNo" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS "TreasuryOutflow" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" "TreasuryOutflowKind" NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "amount" INTEGER NOT NULL,
    "concept" TEXT NOT NULL,
    "method" "PaymentMethodType" NOT NULL DEFAULT 'TRANSFERENCIA',
    "fromBankAccountId" TEXT,
    "toBankAccountId" TEXT,
    "expenseAccountId" TEXT,
    "counterpartyName" TEXT,
    "counterpartyRut" TEXT,
    "operationRef" TEXT,
    "traceNote" TEXT,
    "attachmentRef" TEXT,
    "attachmentName" TEXT,
    "status" "TreasuryOutflowStatus" NOT NULL DEFAULT 'ACTIVE',
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "journalEntryId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TreasuryOutflow_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "TreasuryOutflowSource" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "outflowId" TEXT NOT NULL,
    "billingPaymentId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,

    CONSTRAINT "TreasuryOutflowSource_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TreasuryOutflow_companyId_date_idx" ON "TreasuryOutflow"("companyId", "date");

CREATE INDEX IF NOT EXISTS "TreasuryOutflow_companyId_status_idx" ON "TreasuryOutflow"("companyId", "status");

CREATE INDEX IF NOT EXISTS "TreasuryOutflowSource_companyId_billingPaymentId_idx" ON "TreasuryOutflowSource"("companyId", "billingPaymentId");

CREATE UNIQUE INDEX IF NOT EXISTS "TreasuryOutflowSource_outflowId_billingPaymentId_key" ON "TreasuryOutflowSource"("outflowId", "billingPaymentId");

CREATE INDEX IF NOT EXISTS "BillingPayment_bankAccountId_idx" ON "BillingPayment"("bankAccountId");

CREATE UNIQUE INDEX IF NOT EXISTS "BillingPayment_companyId_receiptNo_key" ON "BillingPayment"("companyId", "receiptNo");

DO $$ BEGIN
  ALTER TABLE "BillingPayment" ADD CONSTRAINT "BillingPayment_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TreasuryOutflow" ADD CONSTRAINT "TreasuryOutflow_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TreasuryOutflow" ADD CONSTRAINT "TreasuryOutflow_fromBankAccountId_fkey" FOREIGN KEY ("fromBankAccountId") REFERENCES "BankAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TreasuryOutflow" ADD CONSTRAINT "TreasuryOutflow_toBankAccountId_fkey" FOREIGN KEY ("toBankAccountId") REFERENCES "BankAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TreasuryOutflow" ADD CONSTRAINT "TreasuryOutflow_expenseAccountId_fkey" FOREIGN KEY ("expenseAccountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TreasuryOutflowSource" ADD CONSTRAINT "TreasuryOutflowSource_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TreasuryOutflowSource" ADD CONSTRAINT "TreasuryOutflowSource_outflowId_fkey" FOREIGN KEY ("outflowId") REFERENCES "TreasuryOutflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TreasuryOutflowSource" ADD CONSTRAINT "TreasuryOutflowSource_billingPaymentId_fkey" FOREIGN KEY ("billingPaymentId") REFERENCES "BillingPayment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
