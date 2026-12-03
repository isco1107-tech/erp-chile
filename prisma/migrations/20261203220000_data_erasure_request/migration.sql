-- Solicitudes de borrado de datos por categorías (ADR 0019). Aditiva e idempotente: tabla nueva sin llave
-- foránea a "Company" (como "CompanyErasureRequest": sobrevive a la empresa y se cruza a mano por companyId).

CREATE TABLE IF NOT EXISTS "DataErasureRequest" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "companyRut" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "requested" TEXT[],
    "categories" TEXT[],
    "reason" TEXT,
    "requestedByUserId" TEXT NOT NULL,
    "requestedByName" TEXT NOT NULL,
    "requestedByEmail" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "preview" JSONB,
    "decidedAt" TIMESTAMP(3),
    "decidedOrder" INTEGER,
    "decisionNote" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "result" JSONB,

    CONSTRAINT "DataErasureRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DataErasureRequest_companyId_status_idx" ON "DataErasureRequest"("companyId", "status");
