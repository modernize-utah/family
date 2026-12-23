-- Family domain: profiles, persons, households, memberships, invites, relationships.
-- Family tables are user- and family-scoped. Auth tables stay unscoped.
-- API keys gain an optional issuer so agents can act as a person.

ALTER TABLE "api_keys" ADD COLUMN "user_id" TEXT;
CREATE INDEX "api_keys_user_id_idx" ON "api_keys"("user_id");
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "profiles" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "given_name" TEXT NOT NULL DEFAULT '',
  "family_name" TEXT NOT NULL DEFAULT '',
  "preferred_name" TEXT NOT NULL DEFAULT '',
  "display_name" TEXT NOT NULL DEFAULT '',
  "bio" TEXT NOT NULL DEFAULT '',
  "birth_date" DATE,
  "sex" TEXT,
  "phone" TEXT NOT NULL DEFAULT '',
  "image" TEXT,
  "onboarding_completed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "profiles_user_id_key" ON "profiles"("user_id");
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "persons" (
  "id" TEXT NOT NULL,
  "user_id" TEXT,
  "email" TEXT,
  "given_name" TEXT NOT NULL DEFAULT '',
  "family_name" TEXT NOT NULL DEFAULT '',
  "display_name" TEXT NOT NULL DEFAULT '',
  "birth_date" DATE,
  "sex" TEXT,
  "living" BOOLEAN NOT NULL DEFAULT true,
  "created_by_user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "persons_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "persons_user_id_key" ON "persons"("user_id");
CREATE UNIQUE INDEX "persons_email_key" ON "persons"("email");
ALTER TABLE "persons" ADD CONSTRAINT "persons_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "families" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "created_by_user_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "families_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "family_memberships" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "kinship" TEXT NOT NULL DEFAULT 'other',
  "access_role" TEXT NOT NULL DEFAULT 'viewer',
  "invited_by_user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "family_memberships_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "family_memberships_family_id_person_id_key" ON "family_memberships"("family_id", "person_id");
CREATE INDEX "family_memberships_family_id_idx" ON "family_memberships"("family_id");
CREATE INDEX "family_memberships_person_id_idx" ON "family_memberships"("person_id");
ALTER TABLE "family_memberships" ADD CONSTRAINT "family_memberships_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "family_memberships" ADD CONSTRAINT "family_memberships_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "family_invites" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "family_invites_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "family_invites_family_id_idx" ON "family_invites"("family_id");
CREATE INDEX "family_invites_email_status_idx" ON "family_invites"("email", "status");
ALTER TABLE "family_invites" ADD CONSTRAINT "family_invites_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "family_invites" ADD CONSTRAINT "family_invites_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "relationships" (
  "id" TEXT NOT NULL,
  "from_person_id" TEXT NOT NULL,
  "to_person_id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "subtype" TEXT NOT NULL DEFAULT 'biological',
  "family_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "relationships_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "relationships_from_person_id_to_person_id_type_key" ON "relationships"("from_person_id", "to_person_id", "type");
CREATE INDEX "relationships_from_person_id_idx" ON "relationships"("from_person_id");
CREATE INDEX "relationships_to_person_id_idx" ON "relationships"("to_person_id");
CREATE INDEX "relationships_family_id_idx" ON "relationships"("family_id");
ALTER TABLE "relationships" ADD CONSTRAINT "relationships_from_person_id_fkey" FOREIGN KEY ("from_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "relationships" ADD CONSTRAINT "relationships_to_person_id_fkey" FOREIGN KEY ("to_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "relationships" ADD CONSTRAINT "relationships_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS TEXT AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_current_family_id() RETURNS TEXT AS $$
  SELECT NULLIF(current_setting('app.family_id', true), '');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_lookup_email() RETURNS TEXT AS $$
  SELECT NULLIF(current_setting('app.lookup_email', true), '');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_user_person_id() RETURNS TEXT AS $$
  SELECT "id" FROM "persons" WHERE "user_id" = app_current_user_id() LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION app_user_in_family(fid TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships" fm
    JOIN "persons" p ON p."id" = fm."person_id"
    WHERE fm."family_id" = fid
      AND p."user_id" = app_current_user_id()
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "profiles" FORCE ROW LEVEL SECURITY;
ALTER TABLE "persons" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "persons" FORCE ROW LEVEL SECURITY;
ALTER TABLE "families" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "families" FORCE ROW LEVEL SECURITY;
ALTER TABLE "family_memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "family_memberships" FORCE ROW LEVEL SECURITY;
ALTER TABLE "family_invites" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "family_invites" FORCE ROW LEVEL SECURITY;
ALTER TABLE "relationships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "relationships" FORCE ROW LEVEL SECURITY;

CREATE POLICY "profiles_own" ON "profiles"
  FOR ALL
  USING ("user_id" = app_current_user_id())
  WITH CHECK ("user_id" = app_current_user_id());

CREATE POLICY "persons_visible" ON "persons"
  FOR SELECT
  USING (
    "user_id" = app_current_user_id()
    OR "email" = app_lookup_email()
    OR "created_by_user_id" = app_current_user_id()
    OR EXISTS (
      SELECT 1 FROM "family_memberships" fm
      WHERE fm."person_id" = "persons"."id"
        AND (
          fm."family_id" = app_current_family_id()
          OR app_user_in_family(fm."family_id")
        )
    )
  );

CREATE POLICY "persons_write" ON "persons"
  FOR INSERT
  WITH CHECK (
    "user_id" = app_current_user_id()
    OR "created_by_user_id" = app_current_user_id()
    OR app_current_family_id() IS NOT NULL
  );

CREATE POLICY "persons_update" ON "persons"
  FOR UPDATE
  USING (
    "user_id" = app_current_user_id()
    OR "email" = app_lookup_email()
    OR "created_by_user_id" = app_current_user_id()
    OR app_current_family_id() IS NOT NULL
  )
  WITH CHECK (
    "user_id" = app_current_user_id()
    OR "created_by_user_id" = app_current_user_id()
    OR app_current_family_id() IS NOT NULL
    OR "email" = app_lookup_email()
  );

CREATE POLICY "families_visible" ON "families"
  FOR SELECT
  USING (
    "id" = app_current_family_id()
    OR app_user_in_family("id")
    OR "created_by_user_id" = app_current_user_id()
  );

CREATE POLICY "families_insert" ON "families"
  FOR INSERT
  WITH CHECK ("created_by_user_id" = app_current_user_id());

CREATE POLICY "families_update" ON "families"
  FOR UPDATE
  USING (
    "id" = app_current_family_id()
    OR app_user_in_family("id")
  )
  WITH CHECK (
    "id" = app_current_family_id()
    OR app_user_in_family("id")
  );

CREATE POLICY "families_delete" ON "families"
  FOR DELETE
  USING (
    "id" = app_current_family_id()
    OR app_user_in_family("id")
  );

CREATE POLICY "family_memberships_visible" ON "family_memberships"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
    OR "person_id" = app_user_person_id()
  );

CREATE POLICY "family_memberships_write" ON "family_memberships"
  FOR ALL
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  )
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
  );

CREATE POLICY "family_invites_visible" ON "family_invites"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
    OR "email" = app_lookup_email()
  );

CREATE POLICY "family_invites_write" ON "family_invites"
  FOR ALL
  USING (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
    OR "email" = app_lookup_email()
  )
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR app_user_in_family("family_id")
    OR "email" = app_lookup_email()
  );

CREATE POLICY "relationships_visible" ON "relationships"
  FOR SELECT
  USING (
    "family_id" = app_current_family_id()
    OR ("family_id" IS NOT NULL AND app_user_in_family("family_id"))
    OR "from_person_id" = app_user_person_id()
    OR "to_person_id" = app_user_person_id()
    OR EXISTS (
      SELECT 1 FROM "family_memberships" fm
      WHERE fm."person_id" IN ("relationships"."from_person_id", "relationships"."to_person_id")
        AND app_user_in_family(fm."family_id")
    )
  );

CREATE POLICY "relationships_write" ON "relationships"
  FOR ALL
  USING (
    "family_id" = app_current_family_id()
    OR ("family_id" IS NOT NULL AND app_user_in_family("family_id"))
  )
  WITH CHECK (
    "family_id" = app_current_family_id()
    OR ("family_id" IS NOT NULL AND app_user_in_family("family_id"))
    OR app_current_user_id() IS NOT NULL
  );
