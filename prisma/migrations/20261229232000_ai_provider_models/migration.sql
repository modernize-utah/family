-- Models and pricing discovered from each AI provider's API by the daily sync.

CREATE TABLE "ai_provider_models" (
    "provider" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "display_name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "context_window" INTEGER NOT NULL DEFAULT 0,
    "max_output_tokens" INTEGER NOT NULL DEFAULT 0,
    "input_rate" DOUBLE PRECISION,
    "output_rate" DOUBLE PRECISION,
    "cache_read_rate" DOUBLE PRECISION,
    "cache_write_rate" DOUBLE PRECISION,
    "rates_source" TEXT,
    "released_at" TIMESTAMP(3),
    "retires_at" TIMESTAMP(3),
    "synced_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_provider_models_pkey" PRIMARY KEY ("provider","model_id")
);

ALTER TABLE "ai_provider_models" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_provider_models" FORCE ROW LEVEL SECURITY;

CREATE POLICY "ai_provider_models_job" ON "ai_provider_models"
  FOR ALL USING (app_ai_job()) WITH CHECK (app_ai_job());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "ai_provider_models" TO app_rls;
  END IF;
END
$$;
