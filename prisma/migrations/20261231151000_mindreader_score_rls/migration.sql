-- Let a finished Mindreader game write member scores through the join-code scope.

DROP POLICY IF EXISTS "mindreader_member_scores_select" ON "mindreader_member_scores";
DROP POLICY IF EXISTS "mindreader_member_scores_insert" ON "mindreader_member_scores";

CREATE POLICY "mindreader_member_scores_select" ON "mindreader_member_scores"
  FOR SELECT
  USING (
    app_user_in_family("family_id")
    OR EXISTS (
      SELECT 1 FROM "games" g
      WHERE g."id" = "mindreader_member_scores"."game_id"
        AND g."code_hash" = app_game_code_hash()
    )
  );

CREATE POLICY "mindreader_member_scores_insert" ON "mindreader_member_scores"
  FOR INSERT
  WITH CHECK (
    app_user_in_family("family_id")
    OR EXISTS (
      SELECT 1 FROM "games" g
      WHERE g."id" = "mindreader_member_scores"."game_id"
        AND g."code_hash" = app_game_code_hash()
    )
  );
