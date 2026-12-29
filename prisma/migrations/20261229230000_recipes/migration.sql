-- Family recipes with scalable ingredients, and links from meal items.

CREATE TABLE "recipes" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "created_by_person_id" TEXT,
  "title" TEXT NOT NULL,
  "base_servings" INTEGER NOT NULL,
  "instructions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "visibility" TEXT NOT NULL DEFAULT 'immediate',
  "source_url" TEXT,
  "source_image_urls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "image_url" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "recipes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recipes_base_servings_check" CHECK ("base_servings" > 0),
  CONSTRAINT "recipes_visibility_check" CHECK ("visibility" IN ('immediate', 'extended'))
);

CREATE UNIQUE INDEX "recipes_id_family_id_key" ON "recipes"("id", "family_id");
CREATE INDEX "recipes_family_id_idx" ON "recipes"("family_id");
CREATE INDEX "recipes_created_by_person_id_idx" ON "recipes"("created_by_person_id");
ALTER TABLE "recipes"
  ADD CONSTRAINT "recipes_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipes"
  ADD CONSTRAINT "recipes_created_by_person_id_fkey"
  FOREIGN KEY ("created_by_person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "recipe_ingredients" (
  "id" TEXT NOT NULL,
  "recipe_id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "name" TEXT NOT NULL,
  "numerator" INTEGER,
  "denominator" INTEGER,
  "max_numerator" INTEGER,
  "max_denominator" INTEGER,
  "unit" TEXT NOT NULL DEFAULT '',
  "note" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "recipe_ingredients_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recipe_ingredients_amount_check" CHECK (
    ("numerator" IS NULL AND "denominator" IS NULL)
    OR ("numerator" IS NOT NULL AND "denominator" IS NOT NULL AND "numerator" > 0 AND "denominator" > 0)
  ),
  CONSTRAINT "recipe_ingredients_max_amount_check" CHECK (
    ("max_numerator" IS NULL AND "max_denominator" IS NULL)
    OR ("numerator" IS NOT NULL AND "max_numerator" IS NOT NULL AND "max_denominator" IS NOT NULL
        AND "max_numerator" > 0 AND "max_denominator" > 0)
  )
);

CREATE INDEX "recipe_ingredients_recipe_id_family_id_idx" ON "recipe_ingredients"("recipe_id", "family_id");
-- The composite key keeps every ingredient in the same family as its recipe.
ALTER TABLE "recipe_ingredients"
  ADD CONSTRAINT "recipe_ingredients_recipe_id_family_id_fkey"
  FOREIGN KEY ("recipe_id", "family_id") REFERENCES "recipes"("id", "family_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One row per model-backed import, used only to cap daily imports.
CREATE TABLE "recipe_import_events" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "recipe_import_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "recipe_import_events_family_id_created_at_idx" ON "recipe_import_events"("family_id", "created_at");
ALTER TABLE "recipe_import_events"
  ADD CONSTRAINT "recipe_import_events_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "meal_items" ADD COLUMN "recipe_id" TEXT;
CREATE INDEX "meal_items_recipe_id_idx" ON "meal_items"("recipe_id");
ALTER TABLE "meal_items"
  ADD CONSTRAINT "meal_items_recipe_id_fkey"
  FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Mirrors canManageMeals: the creator, or a parent who manages the family's meals.
CREATE OR REPLACE FUNCTION app_can_manage_recipe(fid TEXT, creator TEXT) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "family_memberships" fm
    JOIN "persons" p ON p."id" = fm."person_id"
    WHERE fm."family_id" = fid
      AND fm."person_id" = app_user_person_id()
      AND (
        fm."person_id" = creator
        OR (
          fm."kinship" IN ('mother', 'father', 'parent', 'guardian', 'step_parent')
          AND COALESCE(p."username", '') = ''
        )
      )
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

ALTER TABLE "recipes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recipes" FORCE ROW LEVEL SECURITY;
CREATE POLICY "recipes_select" ON "recipes" FOR SELECT
  USING (
    app_user_in_family("family_id")
    OR ("visibility" = 'extended' AND app_family_connected_to_viewer("family_id"))
  );
CREATE POLICY "recipes_insert" ON "recipes" FOR INSERT
  WITH CHECK (app_user_in_family("family_id") AND "created_by_person_id" = app_user_person_id());
CREATE POLICY "recipes_update" ON "recipes" FOR UPDATE
  USING (app_can_manage_recipe("family_id", "created_by_person_id"))
  WITH CHECK (app_can_manage_recipe("family_id", "created_by_person_id"));
CREATE POLICY "recipes_delete" ON "recipes" FOR DELETE
  USING (app_can_manage_recipe("family_id", "created_by_person_id"));

ALTER TABLE "recipe_ingredients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recipe_ingredients" FORCE ROW LEVEL SECURITY;
-- Row security on recipes decides whether the parent row is visible here.
CREATE POLICY "recipe_ingredients_select" ON "recipe_ingredients" FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM "recipes" r
    WHERE r."id" = "recipe_ingredients"."recipe_id" AND r."family_id" = "recipe_ingredients"."family_id"
  ));
CREATE POLICY "recipe_ingredients_insert" ON "recipe_ingredients" FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM "recipes" r
    WHERE r."id" = "recipe_ingredients"."recipe_id" AND app_can_manage_recipe(r."family_id", r."created_by_person_id")
  ));
CREATE POLICY "recipe_ingredients_update" ON "recipe_ingredients" FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM "recipes" r
    WHERE r."id" = "recipe_ingredients"."recipe_id" AND app_can_manage_recipe(r."family_id", r."created_by_person_id")
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM "recipes" r
    WHERE r."id" = "recipe_ingredients"."recipe_id" AND app_can_manage_recipe(r."family_id", r."created_by_person_id")
  ));
CREATE POLICY "recipe_ingredients_delete" ON "recipe_ingredients" FOR DELETE
  USING (EXISTS (
    SELECT 1 FROM "recipes" r
    WHERE r."id" = "recipe_ingredients"."recipe_id" AND app_can_manage_recipe(r."family_id", r."created_by_person_id")
  ));

ALTER TABLE "recipe_import_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recipe_import_events" FORCE ROW LEVEL SECURITY;
CREATE POLICY "recipe_import_events_select" ON "recipe_import_events" FOR SELECT
  USING (app_user_in_family("family_id"));
CREATE POLICY "recipe_import_events_insert" ON "recipe_import_events" FOR INSERT
  WITH CHECK (app_user_in_family("family_id"));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_can_manage_recipe(TEXT, TEXT) TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "recipes" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "recipe_ingredients" TO app_rls;
    GRANT SELECT, INSERT ON "recipe_import_events" TO app_rls;
  END IF;
END
$$;
