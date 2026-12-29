-- Images and documents attached to messages. An upload stays private to its sender until it is sent.

CREATE TABLE "message_attachments" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "conversation_id" TEXT,
    "message_id" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "filename" TEXT NOT NULL,
    "media_type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_attachments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "message_attachments_sent_check" CHECK (("message_id" IS NULL) = ("conversation_id" IS NULL))
);

CREATE INDEX "message_attachments_person_id_created_at_idx" ON "message_attachments"("person_id", "created_at");
CREATE INDEX "message_attachments_conversation_id_idx" ON "message_attachments"("conversation_id");
CREATE INDEX "message_attachments_message_id_conversation_id_person_id_idx" ON "message_attachments"("message_id", "conversation_id", "person_id");
CREATE UNIQUE INDEX "messages_id_conversation_id_sender_person_id_key" ON "messages"("id", "conversation_id", "sender_person_id");

ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- A file can only join a message its uploader sent in that conversation.
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_message_id_conversation_id_person_id_fkey" FOREIGN KEY ("message_id", "conversation_id", "person_id") REFERENCES "messages"("id", "conversation_id", "sender_person_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "message_attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "message_attachments" FORCE ROW LEVEL SECURITY;

CREATE POLICY "message_attachments_visible" ON "message_attachments"
  FOR SELECT USING (
    ("message_id" IS NULL AND "person_id" = app_user_person_id())
    OR ("message_id" IS NOT NULL AND app_user_in_conversation("conversation_id"))
  );

CREATE POLICY "message_attachments_upload" ON "message_attachments"
  FOR INSERT WITH CHECK ("person_id" = app_user_person_id() AND "message_id" IS NULL);

CREATE POLICY "message_attachments_send" ON "message_attachments"
  FOR UPDATE
  USING ("person_id" = app_user_person_id() AND "message_id" IS NULL)
  WITH CHECK ("person_id" = app_user_person_id() AND "message_id" IS NOT NULL AND app_user_in_conversation("conversation_id"));

CREATE POLICY "message_attachments_discard" ON "message_attachments"
  FOR DELETE USING ("person_id" = app_user_person_id() AND "message_id" IS NULL);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, DELETE ON "message_attachments" TO app_rls;
    GRANT UPDATE ("conversation_id", "message_id", "position") ON "message_attachments" TO app_rls;
  END IF;
END
$$;
