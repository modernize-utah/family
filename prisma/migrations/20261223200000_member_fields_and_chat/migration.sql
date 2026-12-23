-- Person contact fields and in-app family chat.

ALTER TABLE "profiles" ADD COLUMN "middle_name" TEXT NOT NULL DEFAULT '';
ALTER TABLE "profiles" ADD COLUMN "alt_email" TEXT NOT NULL DEFAULT '';

ALTER TABLE "persons" ADD COLUMN "middle_name" TEXT NOT NULL DEFAULT '';
ALTER TABLE "persons" ADD COLUMN "alt_email" TEXT NOT NULL DEFAULT '';
ALTER TABLE "persons" ADD COLUMN "phone" TEXT NOT NULL DEFAULT '';

UPDATE "persons" p
SET "phone" = pr."phone"
FROM "profiles" pr
WHERE p."user_id" = pr."user_id"
  AND pr."phone" <> '';

CREATE TABLE "conversations" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "family_id" TEXT,
  "dm_key" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "conversations_dm_key_key" ON "conversations"("dm_key");
CREATE UNIQUE INDEX "conversations_family_id_kind_key" ON "conversations"("family_id", "kind");
CREATE INDEX "conversations_family_id_idx" ON "conversations"("family_id");
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "conversation_members" (
  "id" TEXT NOT NULL,
  "conversation_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "family_id" TEXT,
  "last_read_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "conversation_members_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "conversation_members_conversation_id_person_id_key" ON "conversation_members"("conversation_id", "person_id");
CREATE INDEX "conversation_members_person_id_idx" ON "conversation_members"("person_id");
CREATE INDEX "conversation_members_family_id_idx" ON "conversation_members"("family_id");
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "messages" (
  "id" TEXT NOT NULL,
  "conversation_id" TEXT NOT NULL,
  "sender_person_id" TEXT NOT NULL,
  "family_id" TEXT,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "messages_conversation_id_created_at_idx" ON "messages"("conversation_id", "created_at");
CREATE INDEX "messages_family_id_idx" ON "messages"("family_id");
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_person_id_fkey" FOREIGN KEY ("sender_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "conversations" ("id", "kind", "family_id", "created_at", "updated_at")
SELECT 'conv_' || "id", 'family_group', "id", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "families";

INSERT INTO "conversation_members" ("id", "conversation_id", "person_id", "family_id", "created_at")
SELECT 'cmem_' || fm."id", 'conv_' || fm."family_id", fm."person_id", fm."family_id", CURRENT_TIMESTAMP
FROM "family_memberships" fm
JOIN "persons" p ON p."id" = fm."person_id"
WHERE p."user_id" IS NOT NULL;

CREATE OR REPLACE FUNCTION app_user_in_conversation(cid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "conversation_members" cm
    JOIN "persons" p ON p."id" = cm."person_id"
    WHERE cm."conversation_id" = cid
      AND p."user_id" = app_current_user_id()
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

ALTER TABLE "conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "conversations" FORCE ROW LEVEL SECURITY;
ALTER TABLE "conversation_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "conversation_members" FORCE ROW LEVEL SECURITY;
ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "messages" FORCE ROW LEVEL SECURITY;

CREATE POLICY "conversations_visible" ON "conversations"
  FOR SELECT
  USING (
    app_user_in_conversation("id")
    OR ("family_id" IS NOT NULL AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    ))
  );

CREATE POLICY "conversations_insert" ON "conversations"
  FOR INSERT
  WITH CHECK (app_current_user_id() IS NOT NULL);

CREATE POLICY "conversations_update" ON "conversations"
  FOR UPDATE
  USING (
    app_user_in_conversation("id")
    OR ("family_id" IS NOT NULL AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    ))
  )
  WITH CHECK (app_current_user_id() IS NOT NULL);

CREATE POLICY "conversations_delete" ON "conversations"
  FOR DELETE
  USING (
    "family_id" IS NOT NULL AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "conversation_members_visible" ON "conversation_members"
  FOR SELECT
  USING (
    app_user_in_conversation("conversation_id")
    OR "person_id" = app_user_person_id()
    OR ("family_id" IS NOT NULL AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    ))
  );

CREATE POLICY "conversation_members_insert" ON "conversation_members"
  FOR INSERT
  WITH CHECK (app_current_user_id() IS NOT NULL);

CREATE POLICY "conversation_members_update" ON "conversation_members"
  FOR UPDATE
  USING (
    app_user_in_conversation("conversation_id")
    OR "person_id" = app_user_person_id()
  )
  WITH CHECK (
    app_user_in_conversation("conversation_id")
    OR "person_id" = app_user_person_id()
  );

CREATE POLICY "conversation_members_delete" ON "conversation_members"
  FOR DELETE
  USING (
    "family_id" IS NOT NULL AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    )
  );

CREATE POLICY "messages_visible" ON "messages"
  FOR SELECT
  USING (app_user_in_conversation("conversation_id"));

CREATE POLICY "messages_write" ON "messages"
  FOR INSERT
  WITH CHECK (
    app_user_in_conversation("conversation_id")
    AND "sender_person_id" = app_user_person_id()
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "conversations" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "conversation_members" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "messages" TO app_rls;
    GRANT EXECUTE ON FUNCTION app_user_in_conversation(TEXT) TO app_rls;
  END IF;
END
$$;
