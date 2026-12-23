-- URL slugs for families and family members (persons / users).

CREATE OR REPLACE FUNCTION tmp_kebab(input TEXT) RETURNS TEXT AS $$
  SELECT NULLIF(
    trim(both '-' from regexp_replace(
      regexp_replace(lower(coalesce(input, '')), '[^a-z0-9]+', '-', 'g'),
      '-+',
      '-',
      'g'
    )),
    ''
  );
$$ LANGUAGE sql IMMUTABLE;

ALTER TABLE "users" ADD COLUMN "slug" TEXT;
ALTER TABLE "families" ADD COLUMN "slug" TEXT;
ALTER TABLE "persons" ADD COLUMN "slug" TEXT;

UPDATE "families"
SET "slug" = COALESCE(tmp_kebab("name"), 'family');

UPDATE "persons"
SET "slug" = COALESCE(
  tmp_kebab(concat_ws(' ', NULLIF("given_name", ''), NULLIF("middle_name", ''), NULLIF("family_name", ''))),
  tmp_kebab("display_name"),
  tmp_kebab(split_part(COALESCE("email", ''), '@', 1)),
  'member'
);

UPDATE "users"
SET "slug" = COALESCE(
  tmp_kebab("name"),
  tmp_kebab(split_part(COALESCE("email", ''), '@', 1)),
  'user'
);

WITH ranked AS (
  SELECT
    "id",
    "slug",
    ROW_NUMBER() OVER (PARTITION BY "slug" ORDER BY "created_at", "id") AS rn
  FROM "families"
)
UPDATE "families" AS family
SET "slug" = CASE
  WHEN ranked.rn = 1 THEN ranked.slug
  ELSE ranked.slug || '-' || ranked.rn::text
END
FROM ranked
WHERE family."id" = ranked."id";

WITH ranked AS (
  SELECT
    "id",
    "slug",
    ROW_NUMBER() OVER (PARTITION BY "slug" ORDER BY "created_at", "id") AS rn
  FROM "persons"
)
UPDATE "persons" AS person
SET "slug" = CASE
  WHEN ranked.rn = 1 THEN ranked.slug
  ELSE ranked.slug || '-' || ranked.rn::text
END
FROM ranked
WHERE person."id" = ranked."id";

WITH ranked AS (
  SELECT
    "id",
    "slug",
    ROW_NUMBER() OVER (PARTITION BY "slug" ORDER BY "id") AS rn
  FROM "users"
)
UPDATE "users" AS app_user
SET "slug" = CASE
  WHEN ranked.rn = 1 THEN ranked.slug
  ELSE ranked.slug || '-' || ranked.rn::text
END
FROM ranked
WHERE app_user."id" = ranked."id";

UPDATE "families" SET "slug" = 'family-' || "id" WHERE "slug" IS NULL OR "slug" = '';
UPDATE "persons" SET "slug" = 'member-' || "id" WHERE "slug" IS NULL OR "slug" = '';
UPDATE "users" SET "slug" = 'user-' || "id" WHERE "slug" IS NULL OR "slug" = '';

UPDATE "families" SET "slug" = "slug" || '-family' WHERE "slug" = 'new';
UPDATE "persons" SET "slug" = "slug" || '-member' WHERE "slug" IN ('members', 'chat', 'tree', 'identity', 'new');

ALTER TABLE "families" ALTER COLUMN "slug" SET NOT NULL;
ALTER TABLE "persons" ALTER COLUMN "slug" SET NOT NULL;

CREATE UNIQUE INDEX "users_slug_key" ON "users"("slug");
CREATE UNIQUE INDEX "families_slug_key" ON "families"("slug");
CREATE UNIQUE INDEX "persons_slug_key" ON "persons"("slug");

DROP FUNCTION tmp_kebab(TEXT);
