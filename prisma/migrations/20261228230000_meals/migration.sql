-- Family meal catalog, rule sets, suggestions, and date/slot plans.

CREATE TABLE "meal_rule_sets" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "days_of_week" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
  "requires_permission" BOOLEAN NOT NULL DEFAULT false,
  "birthday_only" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "meal_rule_sets_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "meal_rule_sets_family_id_idx" ON "meal_rule_sets"("family_id");
ALTER TABLE "meal_rule_sets"
  ADD CONSTRAINT "meal_rule_sets_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "meal_rules" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "rule_set_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "meal_rules_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "meal_rules_family_id_idx" ON "meal_rules"("family_id");
CREATE INDEX "meal_rules_rule_set_id_idx" ON "meal_rules"("rule_set_id");
ALTER TABLE "meal_rules"
  ADD CONSTRAINT "meal_rules_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meal_rules"
  ADD CONSTRAINT "meal_rules_rule_set_id_fkey"
  FOREIGN KEY ("rule_set_id") REFERENCES "meal_rule_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "meal_rule_set_grants" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "rule_set_id" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "granted_by_person_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "meal_rule_set_grants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "meal_rule_set_grants_rule_set_id_date_key" ON "meal_rule_set_grants"("rule_set_id", "date");
CREATE INDEX "meal_rule_set_grants_family_id_date_idx" ON "meal_rule_set_grants"("family_id", "date");
ALTER TABLE "meal_rule_set_grants"
  ADD CONSTRAINT "meal_rule_set_grants_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meal_rule_set_grants"
  ADD CONSTRAINT "meal_rule_set_grants_rule_set_id_fkey"
  FOREIGN KEY ("rule_set_id") REFERENCES "meal_rule_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meal_rule_set_grants"
  ADD CONSTRAINT "meal_rule_set_grants_granted_by_person_id_fkey"
  FOREIGN KEY ("granted_by_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "meals" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "rule_set_id" TEXT,
  "created_by_person_id" TEXT NOT NULL,
  "accepted_by_person_id" TEXT,
  "accepted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "meals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "meals_family_id_status_idx" ON "meals"("family_id", "status");
CREATE INDEX "meals_created_by_person_id_idx" ON "meals"("created_by_person_id");
ALTER TABLE "meals"
  ADD CONSTRAINT "meals_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meals"
  ADD CONSTRAINT "meals_rule_set_id_fkey"
  FOREIGN KEY ("rule_set_id") REFERENCES "meal_rule_sets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "meals"
  ADD CONSTRAINT "meals_created_by_person_id_fkey"
  FOREIGN KEY ("created_by_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meals"
  ADD CONSTRAINT "meals_accepted_by_person_id_fkey"
  FOREIGN KEY ("accepted_by_person_id") REFERENCES "persons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "meal_items" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "meal_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "requirement_label" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "meal_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "meal_items_family_id_idx" ON "meal_items"("family_id");
CREATE INDEX "meal_items_meal_id_idx" ON "meal_items"("meal_id");
ALTER TABLE "meal_items"
  ADD CONSTRAINT "meal_items_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meal_items"
  ADD CONSTRAINT "meal_items_meal_id_fkey"
  FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "meal_requirement_checks" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "meal_id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "meal_requirement_checks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "meal_requirement_checks_meal_id_label_key" ON "meal_requirement_checks"("meal_id", "label");
CREATE INDEX "meal_requirement_checks_family_id_idx" ON "meal_requirement_checks"("family_id");
ALTER TABLE "meal_requirement_checks"
  ADD CONSTRAINT "meal_requirement_checks_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meal_requirement_checks"
  ADD CONSTRAINT "meal_requirement_checks_meal_id_fkey"
  FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "meal_plans" (
  "id" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "slot" TEXT NOT NULL,
  "meal_id" TEXT NOT NULL,
  "rule_set_id" TEXT,
  "planned_by_person_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "meal_plans_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "meal_plans_family_id_date_slot_key" ON "meal_plans"("family_id", "date", "slot");
CREATE INDEX "meal_plans_family_id_date_idx" ON "meal_plans"("family_id", "date");
ALTER TABLE "meal_plans"
  ADD CONSTRAINT "meal_plans_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meal_plans"
  ADD CONSTRAINT "meal_plans_meal_id_fkey"
  FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meal_plans"
  ADD CONSTRAINT "meal_plans_rule_set_id_fkey"
  FOREIGN KEY ("rule_set_id") REFERENCES "meal_rule_sets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "meal_plans"
  ADD CONSTRAINT "meal_plans_planned_by_person_id_fkey"
  FOREIGN KEY ("planned_by_person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "meal_rule_sets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_rule_sets" FORCE ROW LEVEL SECURITY;
ALTER TABLE "meal_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_rules" FORCE ROW LEVEL SECURITY;
ALTER TABLE "meal_rule_set_grants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_rule_set_grants" FORCE ROW LEVEL SECURITY;
ALTER TABLE "meals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meals" FORCE ROW LEVEL SECURITY;
ALTER TABLE "meal_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_items" FORCE ROW LEVEL SECURITY;
ALTER TABLE "meal_requirement_checks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_requirement_checks" FORCE ROW LEVEL SECURITY;
ALTER TABLE "meal_plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_plans" FORCE ROW LEVEL SECURITY;

CREATE POLICY "meal_rule_sets_select" ON "meal_rule_sets" FOR SELECT
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_rule_sets_insert" ON "meal_rule_sets" FOR INSERT
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_rule_sets_update" ON "meal_rule_sets" FOR UPDATE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"))
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_rule_sets_delete" ON "meal_rule_sets" FOR DELETE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));

CREATE POLICY "meal_rules_select" ON "meal_rules" FOR SELECT
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_rules_insert" ON "meal_rules" FOR INSERT
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_rules_update" ON "meal_rules" FOR UPDATE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"))
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_rules_delete" ON "meal_rules" FOR DELETE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));

CREATE POLICY "meal_rule_set_grants_select" ON "meal_rule_set_grants" FOR SELECT
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_rule_set_grants_insert" ON "meal_rule_set_grants" FOR INSERT
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_rule_set_grants_update" ON "meal_rule_set_grants" FOR UPDATE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"))
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_rule_set_grants_delete" ON "meal_rule_set_grants" FOR DELETE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));

CREATE POLICY "meals_select" ON "meals" FOR SELECT
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meals_insert" ON "meals" FOR INSERT
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meals_update" ON "meals" FOR UPDATE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"))
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meals_delete" ON "meals" FOR DELETE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));

CREATE POLICY "meal_items_select" ON "meal_items" FOR SELECT
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_items_insert" ON "meal_items" FOR INSERT
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_items_update" ON "meal_items" FOR UPDATE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"))
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_items_delete" ON "meal_items" FOR DELETE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));

CREATE POLICY "meal_requirement_checks_select" ON "meal_requirement_checks" FOR SELECT
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_requirement_checks_insert" ON "meal_requirement_checks" FOR INSERT
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_requirement_checks_update" ON "meal_requirement_checks" FOR UPDATE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"))
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_requirement_checks_delete" ON "meal_requirement_checks" FOR DELETE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));

CREATE POLICY "meal_plans_select" ON "meal_plans" FOR SELECT
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_plans_insert" ON "meal_plans" FOR INSERT
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_plans_update" ON "meal_plans" FOR UPDATE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"))
  WITH CHECK ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));
CREATE POLICY "meal_plans_delete" ON "meal_plans" FOR DELETE
  USING ("family_id" = app_current_family_id() OR app_user_in_family("family_id"));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "meal_rule_sets" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "meal_rules" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "meal_rule_set_grants" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "meals" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "meal_items" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "meal_requirement_checks" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "meal_plans" TO app_rls;
  END IF;
END
$$;
