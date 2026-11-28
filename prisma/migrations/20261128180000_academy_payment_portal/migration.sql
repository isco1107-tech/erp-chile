-- Enlaces individuales y comprobantes de mensualidades. Las fichas y los pagos existentes se conservan.
ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "academyBankTransferInfo" TEXT;

ALTER TABLE "AcademyStudent" ADD COLUMN IF NOT EXISTS "paymentPortalToken" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "AcademyStudent_paymentPortalToken_key" ON "AcademyStudent"("paymentPortalToken");

DO $$ BEGIN
  CREATE TYPE "AcademyPaymentMethod" AS ENUM ('TRANSFER', 'KHIPU');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "AcademyPaymentStatus" AS ENUM ('PENDING', 'PAID', 'REJECTED', 'EXPIRED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "AcademyPaymentAttempt" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "period" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "method" "AcademyPaymentMethod" NOT NULL,
  "status" "AcademyPaymentStatus" NOT NULL DEFAULT 'PENDING',
  "receipt" BYTEA,
  "receiptContentType" TEXT,
  "providerPaymentId" TEXT,
  "providerCheckoutUrl" TEXT,
  "expiresAt" TIMESTAMP(3),
  "reviewedAt" TIMESTAMP(3),
  "reviewedById" TEXT,
  "reviewNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AcademyPaymentAttempt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AcademyPaymentAttempt_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "AcademyStudent"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "AcademyPaymentAttempt_providerPaymentId_key" ON "AcademyPaymentAttempt"("providerPaymentId");
CREATE INDEX IF NOT EXISTS "AcademyPaymentAttempt_studentId_period_createdAt_idx" ON "AcademyPaymentAttempt"("studentId", "period", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "AcademyPaymentAttempt_pending_per_month" ON "AcademyPaymentAttempt"("studentId", "period") WHERE "status" = 'PENDING';
