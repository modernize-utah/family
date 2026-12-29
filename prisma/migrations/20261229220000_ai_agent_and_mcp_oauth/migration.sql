-- AI model catalog, usage, child controls, agent conversations, and MCP OAuth.

-- CreateTable
CREATE TABLE "ai_models" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "context_window" INTEGER NOT NULL DEFAULT 0,
    "max_output_tokens" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "child_allowed" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 100,
    "input_rate" DOUBLE PRECISION NOT NULL,
    "output_rate" DOUBLE PRECISION NOT NULL,
    "cache_read_rate" DOUBLE PRECISION,
    "cache_write_rate" DOUBLE PRECISION,
    "rates_source" TEXT NOT NULL DEFAULT 'manual',
    "rates_updated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'chat',
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "cache_read_tokens" INTEGER NOT NULL DEFAULT 0,
    "cache_write_tokens" INTEGER NOT NULL DEFAULT 0,
    "cost_usd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_child_settings" (
    "person_id" TEXT NOT NULL,
    "chat_enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_by_person_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_child_settings_pkey" PRIMARY KEY ("person_id")
);

-- CreateTable
CREATE TABLE "ai_safety_events" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "notified" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_safety_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_conversations" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "model_id" TEXT,
    "busy_until" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_messages" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "message_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "parts" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mcp_oauth_clients" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "redirect_uris" TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mcp_oauth_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mcp_oauth_codes" (
    "id" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "redirect_uri" TEXT NOT NULL,
    "code_challenge" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mcp_oauth_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mcp_oauth_grants" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "refresh_hash" TEXT NOT NULL,
    "previous_refresh_hash" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mcp_oauth_grants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_models_provider_model_id_key" ON "ai_models"("provider", "model_id");

-- CreateIndex
CREATE INDEX "ai_usage_person_id_created_at_idx" ON "ai_usage"("person_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_safety_events_person_id_created_at_idx" ON "ai_safety_events"("person_id", "created_at");

-- CreateIndex
CREATE INDEX "agent_conversations_person_id_updated_at_idx" ON "agent_conversations"("person_id", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "agent_conversations_id_person_id_key" ON "agent_conversations"("id", "person_id");

-- CreateIndex
CREATE INDEX "agent_messages_conversation_id_person_id_idx" ON "agent_messages"("conversation_id", "person_id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_messages_conversation_id_position_key" ON "agent_messages"("conversation_id", "position");

-- CreateIndex
CREATE INDEX "mcp_oauth_clients_created_at_idx" ON "mcp_oauth_clients"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "mcp_oauth_codes_hash_key" ON "mcp_oauth_codes"("hash");

-- CreateIndex
CREATE INDEX "mcp_oauth_codes_client_id_idx" ON "mcp_oauth_codes"("client_id");

-- CreateIndex
CREATE INDEX "mcp_oauth_codes_user_id_idx" ON "mcp_oauth_codes"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "mcp_oauth_grants_refresh_hash_key" ON "mcp_oauth_grants"("refresh_hash");

-- CreateIndex
CREATE INDEX "mcp_oauth_grants_client_id_idx" ON "mcp_oauth_grants"("client_id");

-- CreateIndex
CREATE INDEX "mcp_oauth_grants_user_id_idx" ON "mcp_oauth_grants"("user_id");

-- CreateIndex
CREATE INDEX "mcp_oauth_grants_previous_refresh_hash_idx" ON "mcp_oauth_grants"("previous_refresh_hash");

-- AddForeignKey
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_child_settings" ADD CONSTRAINT "ai_child_settings_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_safety_events" ADD CONSTRAINT "ai_safety_events_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_conversations" ADD CONSTRAINT "agent_conversations_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_messages" ADD CONSTRAINT "agent_messages_conversation_id_person_id_fkey" FOREIGN KEY ("conversation_id", "person_id") REFERENCES "agent_conversations"("id", "person_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_oauth_codes" ADD CONSTRAINT "mcp_oauth_codes_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "mcp_oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_oauth_codes" ADD CONSTRAINT "mcp_oauth_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_oauth_grants" ADD CONSTRAINT "mcp_oauth_grants_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "mcp_oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_oauth_grants" ADD CONSTRAINT "mcp_oauth_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "ai_models" ADD CONSTRAINT "ai_models_provider_check" CHECK ("provider" IN ('openai', 'anthropic', 'google', 'xai'));
ALTER TABLE "ai_models" ADD CONSTRAINT "ai_models_rates_check" CHECK ("input_rate" >= 0 AND "output_rate" >= 0);

-- Rates are US dollars per million tokens.
INSERT INTO "ai_models" ("id", "provider", "model_id", "display_name", "description", "context_window", "max_output_tokens", "enabled", "is_default", "child_allowed", "sort_order", "input_rate", "output_rate", "cache_read_rate", "cache_write_rate", "rates_source", "rates_updated_at", "updated_at") VALUES
  ('aim_anthropic_claude_sonnet_5_6', 'anthropic', 'claude-sonnet-5-6', 'Claude Sonnet 5.6', 'Balanced everyday assistant.', 1000000, 128000, true, true, false, 10, 2, 10, 0.1, 2.5, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_anthropic_claude_haiku_5_5', 'anthropic', 'claude-haiku-5-5', 'Claude Haiku 5.5', 'Fast and low cost.', 1000000, 128000, true, false, true, 20, 0.1, 0.5, 0.01, 0.125, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_anthropic_claude_opus_5_6', 'anthropic', 'claude-opus-5-6', 'Claude Opus 5.6', 'More capable for harder requests.', 1000000, 128000, true, false, false, 30, 4, 20, 0.2, 5, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_openai_gpt_6_2_sol', 'openai', 'gpt-6.2-sol', 'GPT-6.2 Sol', 'Balanced everyday assistant.', 1050000, 128000, true, true, false, 40, 2, 10, 0.1, 2.5, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_openai_gpt_6_luna', 'openai', 'gpt-6-luna', 'GPT-6 Luna', 'Fast and low cost.', 1050000, 128000, true, false, true, 50, 0.1, 0.5, 0.01, 0.125, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_openai_gpt_6_3_astra', 'openai', 'gpt-6.3-astra', 'GPT-6.3 Astra', 'Most capable for harder requests.', 1050000, 128000, true, false, false, 60, 8, 40, 0.4, 10, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_google_gemini_4_hydrogen', 'google', 'gemini-4-hydrogen', 'Gemini 4 Hydrogen', 'Balanced everyday assistant.', 1048576, 65536, true, true, false, 70, 1.5, 7.5, 0.075, NULL, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_google_gemini_3_5_flash_lite', 'google', 'gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite', 'Fast and low cost.', 1048576, 65536, true, false, false, 80, 0.3, 2.5, 0.03, NULL, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_google_gemini_4_neon', 'google', 'gemini-4-neon', 'Gemini 4 Neon', 'More capable for harder requests.', 1048576, 65536, true, false, false, 90, 3, 15, 0.15, NULL, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_xai_grok_4_7', 'xai', 'grok-4.7', 'Grok 4.7', 'Most capable Grok assistant.', 500000, 500000, true, true, false, 100, 2, 6, 0.5, NULL, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aim_xai_grok_4_3', 'xai', 'grok-4.3', 'Grok 4.3', 'Lower-cost Grok assistant.', 1000000, 30000, true, false, true, 110, 1.25, 2.5, 0.2, NULL, 'seed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

CREATE OR REPLACE FUNCTION app_ai_job() RETURNS BOOLEAN AS $$
  SELECT COALESCE(current_setting('app.ai_job', true) = '1', false);
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_mcp_oauth() RETURNS BOOLEAN AS $$
  SELECT COALESCE(current_setting('app.mcp_oauth', true) = '1', false);
$$ LANGUAGE sql STABLE;

-- A parent owner or editor in the same household as a child or minor.
CREATE OR REPLACE FUNCTION app_ai_guardian_of(child_id TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships" parent_fm
    JOIN "family_memberships" child_fm ON child_fm."family_id" = parent_fm."family_id"
    JOIN "persons" parent_p ON parent_p."id" = parent_fm."person_id"
    JOIN "persons" child_p ON child_p."id" = child_fm."person_id"
    WHERE parent_fm."person_id" = app_user_person_id()
      AND child_fm."person_id" = child_id
      AND child_fm."person_id" <> parent_fm."person_id"
      AND parent_fm."kinship" IN ('mother', 'father', 'parent', 'guardian', 'step_parent')
      AND parent_fm."access_role" IN ('owner', 'editor')
      AND parent_p."username" IS NULL
      AND (
        child_fm."kinship" IN ('child', 'son', 'daughter')
        OR child_p."username" IS NOT NULL
        OR child_p."birth_date" > (CURRENT_DATE - INTERVAL '18 years')
      )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

ALTER TABLE "ai_models" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_models" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_usage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_usage" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_child_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_child_settings" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_safety_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_safety_events" FORCE ROW LEVEL SECURITY;
ALTER TABLE "agent_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agent_conversations" FORCE ROW LEVEL SECURITY;
ALTER TABLE "agent_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agent_messages" FORCE ROW LEVEL SECURITY;
ALTER TABLE "mcp_oauth_clients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mcp_oauth_clients" FORCE ROW LEVEL SECURITY;
ALTER TABLE "mcp_oauth_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mcp_oauth_codes" FORCE ROW LEVEL SECURITY;
ALTER TABLE "mcp_oauth_grants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mcp_oauth_grants" FORCE ROW LEVEL SECURITY;

CREATE POLICY "ai_models_select" ON "ai_models"
  FOR SELECT USING (app_ai_job() OR app_app_admin() OR app_user_person_id() IS NOT NULL);
CREATE POLICY "ai_models_insert" ON "ai_models"
  FOR INSERT WITH CHECK (app_app_admin());
CREATE POLICY "ai_models_update" ON "ai_models"
  FOR UPDATE USING (app_ai_job() OR app_app_admin()) WITH CHECK (app_ai_job() OR app_app_admin());
CREATE POLICY "ai_models_delete" ON "ai_models"
  FOR DELETE USING (app_app_admin());

-- Usage and safety events are append-only so limits cannot be reset.
CREATE POLICY "ai_usage_select" ON "ai_usage"
  FOR SELECT USING ("person_id" = app_user_person_id());
CREATE POLICY "ai_usage_insert" ON "ai_usage"
  FOR INSERT WITH CHECK ("person_id" = app_user_person_id());
CREATE POLICY "ai_safety_events_select" ON "ai_safety_events"
  FOR SELECT USING ("person_id" = app_user_person_id() OR app_ai_guardian_of("person_id"));
CREATE POLICY "ai_safety_events_insert" ON "ai_safety_events"
  FOR INSERT WITH CHECK ("person_id" = app_user_person_id());

CREATE POLICY "ai_child_settings_select" ON "ai_child_settings"
  FOR SELECT USING ("person_id" = app_user_person_id() OR app_ai_guardian_of("person_id"));
CREATE POLICY "ai_child_settings_insert" ON "ai_child_settings"
  FOR INSERT WITH CHECK (app_ai_guardian_of("person_id"));
CREATE POLICY "ai_child_settings_update" ON "ai_child_settings"
  FOR UPDATE USING (app_ai_guardian_of("person_id")) WITH CHECK (app_ai_guardian_of("person_id"));

CREATE POLICY "agent_conversations_all" ON "agent_conversations"
  FOR ALL USING ("person_id" = app_user_person_id()) WITH CHECK ("person_id" = app_user_person_id());
CREATE POLICY "agent_messages_all" ON "agent_messages"
  FOR ALL USING ("person_id" = app_user_person_id()) WITH CHECK ("person_id" = app_user_person_id());

-- OAuth records are only reachable through the server's OAuth scope.
CREATE POLICY "mcp_oauth_clients_all" ON "mcp_oauth_clients"
  FOR ALL USING (app_mcp_oauth()) WITH CHECK (app_mcp_oauth());
CREATE POLICY "mcp_oauth_codes_all" ON "mcp_oauth_codes"
  FOR ALL USING (app_mcp_oauth()) WITH CHECK (app_mcp_oauth());
CREATE POLICY "mcp_oauth_grants_all" ON "mcp_oauth_grants"
  FOR ALL USING (app_mcp_oauth()) WITH CHECK (app_mcp_oauth());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_ai_job() TO app_rls;
    GRANT EXECUTE ON FUNCTION app_mcp_oauth() TO app_rls;
    GRANT EXECUTE ON FUNCTION app_ai_guardian_of(TEXT) TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "ai_models" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "ai_usage" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "ai_child_settings" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "ai_safety_events" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "agent_conversations" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "agent_messages" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "mcp_oauth_clients" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "mcp_oauth_codes" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "mcp_oauth_grants" TO app_rls;
  END IF;
END
$$;
