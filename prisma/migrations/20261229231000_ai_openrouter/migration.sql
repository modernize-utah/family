-- Allow OpenRouter as an AI provider and seed starter models.

ALTER TABLE "ai_models" DROP CONSTRAINT "ai_models_provider_check";
ALTER TABLE "ai_models" ADD CONSTRAINT "ai_models_provider_check" CHECK ("provider" IN ('openai', 'anthropic', 'google', 'xai', 'openrouter'));

-- Let the table owner add rows while the new models are seeded.
ALTER TABLE "ai_models" NO FORCE ROW LEVEL SECURITY;

-- Rates are US dollars per million tokens.
INSERT INTO "ai_models" ("id", "provider", "model_id", "display_name", "description", "context_window", "max_output_tokens", "enabled", "is_default", "child_allowed", "sort_order", "input_rate", "output_rate", "cache_read_rate", "cache_write_rate", "rates_source", "rates_updated_at", "updated_at") VALUES
  ('aim_openrouter_mistral_large_4_0', 'openrouter', 'mistralai/mistral-large-4-0', 'Mistral Large 4', 'Balanced everyday assistant.', 1048576, 262144, true, true, false, 120, 0.7, 2.1, 0.07, NULL, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_openrouter_mistral_5_flash', 'openrouter', 'mistralai/mistral-5-flash', 'Mistral 5 Flash', 'Fast and low cost.', 1048576, 262144, true, false, false, 130, 0.084, 0.24, 0.01, NULL, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_openrouter_muse_spark_1_3', 'openrouter', 'meta/muse-spark-1.3', 'Muse Spark 1.3', 'More capable for harder requests.', 1048576, 131072, true, false, false, 140, 1.25, 4.25, 0.15, NULL, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

ALTER TABLE "ai_models" FORCE ROW LEVEL SECURITY;
