-- One saved dashboard per person in each family.

CREATE TABLE "dashboards" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "family_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "widgets" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dashboards_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dashboards_person_id_family_id_key" ON "dashboards"("person_id", "family_id");
CREATE INDEX "dashboards_family_id_idx" ON "dashboards"("family_id");

ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "dashboards" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dashboards" FORCE ROW LEVEL SECURITY;

CREATE POLICY "dashboards_all" ON "dashboards"
  FOR ALL
  USING ("person_id" = app_user_person_id() AND app_user_in_family("family_id"))
  WITH CHECK ("person_id" = app_user_person_id() AND app_user_in_family("family_id"));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "dashboards" TO app_rls;
  END IF;
END
$$;
