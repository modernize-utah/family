-- Favorite things on a person's profile, with liked and disliked items.

CREATE TABLE "favorite_things" (
  "id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'unranked',
  "visibility" TEXT NOT NULL DEFAULT 'immediate',
  "preference" TEXT NOT NULL DEFAULT '',
  "retired_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "favorite_things_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "favorite_things_kind_check" CHECK ("kind" IN ('ranked', 'unranked', 'single')),
  CONSTRAINT "favorite_things_visibility_check" CHECK ("visibility" IN ('public', 'immediate', 'extended', 'private'))
);

CREATE UNIQUE INDEX "favorite_things_id_person_id_key" ON "favorite_things"("id", "person_id");
CREATE INDEX "favorite_things_person_id_idx" ON "favorite_things"("person_id");
ALTER TABLE "favorite_things"
  ADD CONSTRAINT "favorite_things_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "favorite_thing_items" (
  "id" TEXT NOT NULL,
  "favorite_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "sentiment" TEXT NOT NULL DEFAULT 'like',
  "name" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "link" TEXT,
  "image_url" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "favorite_thing_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "favorite_thing_items_sentiment_check" CHECK ("sentiment" IN ('like', 'dislike'))
);

CREATE INDEX "favorite_thing_items_favorite_id_person_id_idx" ON "favorite_thing_items"("favorite_id", "person_id");
CREATE INDEX "favorite_thing_items_person_id_idx" ON "favorite_thing_items"("person_id");
-- The composite key keeps every item owned by the same person as its favorite.
ALTER TABLE "favorite_thing_items"
  ADD CONSTRAINT "favorite_thing_items_favorite_id_person_id_fkey"
  FOREIGN KEY ("favorite_id", "person_id") REFERENCES "favorite_things"("id", "person_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "favorite_things" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "favorite_things" FORCE ROW LEVEL SECURITY;
ALTER TABLE "favorite_thing_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "favorite_thing_items" FORCE ROW LEVEL SECURITY;

CREATE POLICY "favorite_things_select" ON "favorite_things"
  FOR SELECT
  USING (
    "person_id" = app_user_person_id()
    OR (
      "visibility" = 'public'
      AND EXISTS (
        SELECT 1 FROM "persons" p
        WHERE p."id" = "favorite_things"."person_id"
          AND p."slug" = app_public_profile_slug()
      )
    )
    OR app_person_linked_to_viewer("person_id")
  );

CREATE POLICY "favorite_things_insert" ON "favorite_things"
  FOR INSERT WITH CHECK ("person_id" = app_user_person_id());
CREATE POLICY "favorite_things_update" ON "favorite_things"
  FOR UPDATE USING ("person_id" = app_user_person_id()) WITH CHECK ("person_id" = app_user_person_id());
CREATE POLICY "favorite_things_delete" ON "favorite_things"
  FOR DELETE USING ("person_id" = app_user_person_id());

-- Row security on favorite_things decides whether the parent row is visible here.
CREATE POLICY "favorite_thing_items_select" ON "favorite_thing_items"
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM "favorite_things" f
      WHERE f."id" = "favorite_thing_items"."favorite_id"
        AND f."person_id" = "favorite_thing_items"."person_id"
    )
  );

CREATE POLICY "favorite_thing_items_insert" ON "favorite_thing_items"
  FOR INSERT WITH CHECK ("person_id" = app_user_person_id());
CREATE POLICY "favorite_thing_items_update" ON "favorite_thing_items"
  FOR UPDATE USING ("person_id" = app_user_person_id()) WITH CHECK ("person_id" = app_user_person_id());
CREATE POLICY "favorite_thing_items_delete" ON "favorite_thing_items"
  FOR DELETE USING ("person_id" = app_user_person_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "favorite_things" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "favorite_thing_items" TO app_rls;
  END IF;
END
$$;
