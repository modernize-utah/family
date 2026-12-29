-- Files attached to assistant chats, and the inputs each AI model accepts.

ALTER TABLE "ai_models" ADD COLUMN "input_modalities" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Let the table owner fill in the seeded models. Others are looked up when first needed.
ALTER TABLE "ai_models" NO FORCE ROW LEVEL SECURITY;
UPDATE "ai_models" SET "input_modalities" = ARRAY['text', 'image', 'pdf']
WHERE ("provider", "model_id") IN (
  ('anthropic', 'claude-sonnet-5-6'), ('anthropic', 'claude-haiku-5-5'), ('anthropic', 'claude-opus-5-6'),
  ('openai', 'gpt-6.2-sol'), ('openai', 'gpt-6-luna'), ('openai', 'gpt-6.3-astra'),
  ('google', 'gemini-4-hydrogen'), ('google', 'gemini-3.5-flash-lite'), ('google', 'gemini-4-neon'),
  ('xai', 'grok-4.7'), ('xai', 'grok-4.3'),
  ('openrouter', 'meta/muse-spark-1.3')
);
UPDATE "ai_models" SET "input_modalities" = ARRAY['text', 'image']
WHERE ("provider", "model_id") IN (('openrouter', 'mistralai/mistral-large-4-0'), ('openrouter', 'mistralai/mistral-5-flash'));
ALTER TABLE "ai_models" FORCE ROW LEVEL SECURITY;

CREATE TABLE "agent_attachments" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "conversation_id" TEXT,
    "filename" TEXT NOT NULL,
    "media_type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "text" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_attachments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "agent_attachments_person_id_created_at_idx" ON "agent_attachments"("person_id", "created_at");
CREATE INDEX "agent_attachments_conversation_id_person_id_idx" ON "agent_attachments"("conversation_id", "person_id");

ALTER TABLE "agent_attachments" ADD CONSTRAINT "agent_attachments_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "agent_attachments" ADD CONSTRAINT "agent_attachments_conversation_id_person_id_fkey" FOREIGN KEY ("conversation_id", "person_id") REFERENCES "agent_conversations"("id", "person_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "agent_attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agent_attachments" FORCE ROW LEVEL SECURITY;

CREATE POLICY "agent_attachments_all" ON "agent_attachments"
  FOR ALL USING ("person_id" = app_user_person_id()) WITH CHECK ("person_id" = app_user_person_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "agent_attachments" TO app_rls;
  END IF;
END
$$;
