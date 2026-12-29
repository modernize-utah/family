-- Replace structured meal requirements with plain text instructions on each rule set.

ALTER TABLE "meal_rule_sets" ADD COLUMN "instructions" TEXT NOT NULL DEFAULT '';

-- Let the table owner see every family's rows while existing rules are copied.
ALTER TABLE "meal_rule_sets" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "meal_rules" NO FORCE ROW LEVEL SECURITY;

UPDATE "meal_rule_sets"
SET "instructions" = copied."instructions"
FROM (
  SELECT
    "rule_set_id",
    string_agg(
      CASE WHEN "kind" = 'forbid' THEN 'Cannot include ' ELSE 'Must have ' END || btrim("label"),
      E'\n'
      ORDER BY "created_at", "id"
    ) AS "instructions"
  FROM "meal_rules"
  WHERE btrim("label") <> ''
  GROUP BY "rule_set_id"
) AS copied
WHERE "meal_rule_sets"."id" = copied."rule_set_id";

ALTER TABLE "meal_rule_sets" FORCE ROW LEVEL SECURITY;

DROP TABLE "meal_rules";
DROP TABLE "meal_requirement_checks";
ALTER TABLE "meal_items" DROP COLUMN "requirement_label";
