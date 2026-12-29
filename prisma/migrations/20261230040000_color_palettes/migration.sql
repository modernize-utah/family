-- One color palette per person, readable and writable only by that person.

CREATE TABLE "color_palettes" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "likes" JSONB NOT NULL DEFAULT '[]',
    "dislikes" JSONB NOT NULL DEFAULT '[]',
    "notes" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "color_palettes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "color_palettes_person_id_key" ON "color_palettes"("person_id");

ALTER TABLE "color_palettes" ADD CONSTRAINT "color_palettes_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "color_palettes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "color_palettes" FORCE ROW LEVEL SECURITY;

CREATE POLICY "color_palettes_all" ON "color_palettes"
  FOR ALL
  USING ("person_id" = app_user_person_id())
  WITH CHECK ("person_id" = app_user_person_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "color_palettes" TO app_rls;
  END IF;
END
$$;
