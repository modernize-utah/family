-- Keep the names used inside an immediate family on the person row, so members
-- without an account can have them and every family view can read them.

ALTER TABLE "persons" ADD COLUMN "preferred_name" TEXT NOT NULL DEFAULT '';
ALTER TABLE "persons" ADD COLUMN "family_title" TEXT NOT NULL DEFAULT '';

-- Let the table owner see every row while existing preferred names are copied.
ALTER TABLE "persons" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "profiles" NO FORCE ROW LEVEL SECURITY;

UPDATE "persons"
SET "preferred_name" = btrim("profiles"."preferred_name")
FROM "profiles"
WHERE "profiles"."user_id" = "persons"."user_id"
  AND btrim("profiles"."preferred_name") <> '';

ALTER TABLE "persons" FORCE ROW LEVEL SECURITY;
ALTER TABLE "profiles" FORCE ROW LEVEL SECURITY;
