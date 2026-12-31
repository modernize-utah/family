-- Dated life events on a person's profile, with private supporting files.

CREATE TABLE "milestones" (
  "id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "detail" TEXT NOT NULL DEFAULT '',
  "description" TEXT NOT NULL,
  "location" TEXT NOT NULL,
  "occurred_on" DATE NOT NULL,
  "visibility" TEXT NOT NULL DEFAULT 'immediate',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "milestones_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "milestones_type_check" CHECK ("type" IN ('blessing', 'christening', 'baptism', 'ordination', 'marriage', 'graduation', 'event', 'other')),
  CONSTRAINT "milestones_visibility_check" CHECK ("visibility" IN ('public', 'immediate', 'extended', 'private')),
  CONSTRAINT "milestones_detail_check" CHECK (
    ("type" IN ('ordination', 'graduation', 'event', 'other') AND length(btrim("detail")) > 0)
    OR ("type" IN ('blessing', 'christening', 'baptism', 'marriage') AND "detail" = '')
  )
);

CREATE INDEX "milestones_person_id_idx" ON "milestones"("person_id");
CREATE INDEX "milestones_person_id_occurred_on_idx" ON "milestones"("person_id", "occurred_on");
ALTER TABLE "milestones"
  ADD CONSTRAINT "milestones_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "milestone_attachments" (
  "id" TEXT NOT NULL,
  "milestone_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "media_type" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "width" INTEGER,
  "height" INTEGER,
  "data" BYTEA NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "milestone_attachments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "milestone_attachments_milestone_id_idx" ON "milestone_attachments"("milestone_id");
CREATE INDEX "milestone_attachments_person_id_idx" ON "milestone_attachments"("person_id");
ALTER TABLE "milestone_attachments"
  ADD CONSTRAINT "milestone_attachments_milestone_id_fkey"
  FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "milestone_attachments"
  ADD CONSTRAINT "milestone_attachments_person_id_fkey"
  FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "milestones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "milestones" FORCE ROW LEVEL SECURITY;
ALTER TABLE "milestone_attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "milestone_attachments" FORCE ROW LEVEL SECURITY;

CREATE POLICY "milestones_select" ON "milestones"
  FOR SELECT
  USING (
    "person_id" = app_user_person_id()
    OR app_parent_of_child("person_id")
    OR (
      "visibility" = 'public'
      AND EXISTS (
        SELECT 1 FROM "persons" p
        WHERE p."id" = "milestones"."person_id"
          AND p."slug" = app_public_profile_slug()
      )
    )
    OR app_person_linked_to_viewer("person_id")
  );

CREATE POLICY "milestones_insert" ON "milestones"
  FOR INSERT WITH CHECK ("person_id" = app_user_person_id() OR app_parent_of_child("person_id"));
CREATE POLICY "milestones_update" ON "milestones"
  FOR UPDATE
  USING ("person_id" = app_user_person_id() OR app_parent_of_child("person_id"))
  WITH CHECK ("person_id" = app_user_person_id() OR app_parent_of_child("person_id"));
CREATE POLICY "milestones_delete" ON "milestones"
  FOR DELETE USING ("person_id" = app_user_person_id() OR app_parent_of_child("person_id"));

CREATE POLICY "milestone_attachments_select" ON "milestone_attachments"
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM "milestones" m
      WHERE m."id" = "milestone_attachments"."milestone_id"
        AND (
          m."person_id" = app_user_person_id()
          OR app_parent_of_child(m."person_id")
          OR (
            m."visibility" = 'public'
            AND EXISTS (
              SELECT 1 FROM "persons" p
              WHERE p."id" = m."person_id"
                AND p."slug" = app_public_profile_slug()
            )
          )
          OR app_person_linked_to_viewer(m."person_id")
        )
    )
  );

CREATE POLICY "milestone_attachments_insert" ON "milestone_attachments"
  FOR INSERT WITH CHECK (
    ("person_id" = app_user_person_id() OR app_parent_of_child("person_id"))
    AND EXISTS (
      SELECT 1 FROM "milestones" m
      WHERE m."id" = "milestone_attachments"."milestone_id"
        AND m."person_id" = "milestone_attachments"."person_id"
    )
  );
CREATE POLICY "milestone_attachments_delete" ON "milestone_attachments"
  FOR DELETE USING ("person_id" = app_user_person_id() OR app_parent_of_child("person_id"));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "milestones" TO app_rls;
    GRANT SELECT, INSERT, DELETE ON "milestone_attachments" TO app_rls;
  END IF;
END
$$;
