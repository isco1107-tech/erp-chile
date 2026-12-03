-- Núcleo de empresas, usuarios e invitaciones (auditoría 2026-12-03).
-- Aditiva e idempotente (CLAUDE.md §5): columnas nullable, índices IF NOT
-- EXISTS y nada que quite datos. Se puede correr dos veces sin fallar.

-- 1. Ciclo de vida de la empresa ---------------------------------------------
-- Eliminación pedida: no opera (igual que SUSPENDED) hasta confirmarse o cancelarse.
ALTER TYPE "TenantStatus" ADD VALUE IF NOT EXISTS 'PENDING_DELETION';

ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "trialEndsAt" TIMESTAMP(3);
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "deletionScheduledAt" TIMESTAMP(3);
-- Id de la orden de la Supersuite que creó la empresa: una reentrega no crea otra.
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "provisioningKey" TEXT;
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "legalEntityType" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Company_provisioningKey_key" ON "Company"("provisioningKey");

-- 2. Invitaciones: el token deja de guardarse en claro ------------------------
ALTER TABLE "Invitation" ADD COLUMN IF NOT EXISTS "tokenHash" TEXT;
ALTER TABLE "Invitation" ADD COLUMN IF NOT EXISTS "tokenEncrypted" TEXT;
ALTER TABLE "Invitation" ADD COLUMN IF NOT EXISTS "invitedById" TEXT;
-- Las nuevas dejan `token` en NULL (solo huella + copia cifrada).
ALTER TABLE "Invitation" ALTER COLUMN "token" DROP NOT NULL;
-- Las pendientes de antes se buscan por su huella desde ya (mismo SHA-256 que
-- `hashInvitationToken`): sus enlaces ya enviados siguen sirviendo.
UPDATE "Invitation"
SET "tokenHash" = encode(sha256(convert_to("token", 'UTF8')), 'hex')
WHERE "tokenHash" IS NULL AND "token" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "Invitation_tokenHash_key" ON "Invitation"("tokenHash");

-- 3. Contactos de cualquier país ----------------------------------------------
-- `rutClean` NULL = contacto sin identificador (solo fuera de Chile); el índice
-- único (companyId, rutClean) admite varios NULL. Quitar NOT NULL no toca datos.
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "countryCode" TEXT;
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "taxIdType" TEXT;
ALTER TABLE "Contact" ALTER COLUMN "rutClean" DROP NOT NULL;

-- 4. Índices por empresa que faltaban -----------------------------------------
CREATE INDEX IF NOT EXISTS "SellerSettlementLine_companyId_idx" ON "SellerSettlementLine"("companyId");
CREATE INDEX IF NOT EXISTS "MessageAttachment_companyId_idx" ON "MessageAttachment"("companyId");

-- 5. Un correo, una cuenta (sin distinguir mayúsculas) -------------------------
-- Las cuentas nuevas ya guardan el correo en minúsculas. El índice solo se crea
-- si hoy no hay dos cuentas que difieran solo en mayúsculas: si las hay, NO se
-- falla el despliegue (avisa y queda pendiente de una fusión manual, ver
-- scripts/report-duplicate-emails.ts). Prisma no sabe expresar un índice sobre
-- lower(): mismo caso que `UserSession_one_live_per_user`.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" GROUP BY lower("email") HAVING count(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "User_email_lower_key" ON "User"(lower("email"));
  ELSE
    RAISE NOTICE 'User_email_lower_key no se creó: hay correos repetidos sin distinguir mayúsculas';
  END IF;
END $$;

-- 6. Bitácora de solo agregar --------------------------------------------------
-- Nadie modifica ni borra una huella de `AuditLog`. Dos excepciones:
--  * borrar una cuenta desliga su huella (FK ON DELETE SET NULL sobre userId);
--  * reiniciar o eliminar una empresa (`src/lib/company-erasure/core.ts`)
--    suspende los triggers de las tablas que vacía, igual que con la contabilidad,
--    y quien purga a mano marca `aether.audit_purge = on` en su transacción.
CREATE OR REPLACE FUNCTION "audit_log_append_only"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."userId" IS NOT NULL AND NEW."userId" IS NULL
       AND (to_jsonb(NEW) - 'userId') = (to_jsonb(OLD) - 'userId') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'La bitácora de auditoría no se modifica' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF current_setting('aether.audit_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'La bitácora de auditoría no se borra' USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_audit_log_append_only" ON "AuditLog";
CREATE TRIGGER "trg_audit_log_append_only"
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION "audit_log_append_only"();
