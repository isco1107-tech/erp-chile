-- El identificador tributario de la empresa pasa a ser opcional: una empresa de otro
-- país puede crearse sin él. Aditiva e idempotente (DROP NOT NULL no falla si ya es opcional);
-- el índice único se conserva y Postgres admite varias filas NULL.
ALTER TABLE "Company" ALTER COLUMN "rut" DROP NOT NULL;
