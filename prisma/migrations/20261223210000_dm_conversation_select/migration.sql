-- INSERT ... RETURNING needs the creator to see a DM before membership rows exist.

DROP POLICY IF EXISTS "conversations_visible" ON "conversations";

CREATE POLICY "conversations_visible" ON "conversations"
  FOR SELECT
  USING (
    app_user_in_conversation("id")
    OR ("family_id" IS NOT NULL AND (
      "family_id" = app_current_family_id()
      OR app_user_in_family("family_id")
    ))
    OR (
      "dm_key" IS NOT NULL
      AND app_user_person_id() IS NOT NULL
      AND (
        "dm_key" LIKE app_user_person_id() || ':%'
        OR "dm_key" LIKE '%:' || app_user_person_id()
      )
    )
  );
