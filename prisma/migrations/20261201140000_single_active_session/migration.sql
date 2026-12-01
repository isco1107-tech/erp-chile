-- Sesión única por usuario: cada persona solo puede tener UN dispositivo activo
-- (una licencia no se traspasa). Aditiva e idempotente (CLAUDE.md §5).

-- Motivo del cierre, solo para explicárselo a quien perdió la sesión.
ALTER TABLE "UserSession" ADD COLUMN IF NOT EXISTS "revokedReason" TEXT;

-- Antes de crear el índice único hay que dejar una sola sesión viva por
-- persona, o el índice no se puede crear. Se conserva la más reciente (la que
-- se usó por última vez) y se cierran las demás: quien hoy comparte una cuenta
-- queda con un solo dispositivo desde el despliegue.
UPDATE "UserSession" AS s
SET "revokedAt" = NOW(), "revokedReason" = 'DISPLACED'
FROM (
  SELECT "id",
         ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "lastSeenAt" DESC, "createdAt" DESC, "id" DESC) AS rn
  FROM "UserSession"
  WHERE "revokedAt" IS NULL
) AS ranked
WHERE s."id" = ranked."id" AND ranked.rn > 1;

-- Última barrera: la base se niega a tener dos sesiones vivas de la misma persona.
CREATE UNIQUE INDEX IF NOT EXISTS "UserSession_one_live_per_user" ON "UserSession"("userId") WHERE "revokedAt" IS NULL;
