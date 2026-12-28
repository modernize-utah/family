-- A switched member can update their own person row.

DROP POLICY IF EXISTS "persons_update" ON "persons";
CREATE POLICY "persons_update" ON "persons"
  FOR UPDATE
  USING (
    "user_id" = app_current_user_id()
    OR "email" = app_lookup_email()
    OR "created_by_user_id" = app_current_user_id()
    OR app_current_family_id() IS NOT NULL
    OR "id" = app_user_person_id()
  )
  WITH CHECK (
    "user_id" = app_current_user_id()
    OR "created_by_user_id" = app_current_user_id()
    OR app_current_family_id() IS NOT NULL
    OR "email" = app_lookup_email()
    OR "id" = app_user_person_id()
  );
