ALTER TABLE "turns" ADD COLUMN "reminder_pushed_at" TIMESTAMP(3);

-- Reminders that already fired should not arrive all at once after this release.
ALTER TABLE "turns" NO FORCE ROW LEVEL SECURITY;
UPDATE "turns"
SET "reminder_pushed_at" = COALESCE("reminder_fired_at", "reminder_emailed_at")
WHERE "reminder_fired_at" IS NOT NULL OR "reminder_emailed_at" IS NOT NULL;
ALTER TABLE "turns" FORCE ROW LEVEL SECURITY;

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");
CREATE INDEX "push_subscriptions_person_id_idx" ON "push_subscriptions"("person_id");
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");
CREATE INDEX "push_subscriptions_session_id_idx" ON "push_subscriptions"("session_id");

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- Signing out deletes the session and stops delivery to that device.
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION app_push() RETURNS BOOLEAN AS $$
  SELECT COALESCE(current_setting('app.push', true) = '1', false);
$$ LANGUAGE sql STABLE;

ALTER TABLE "push_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_subscriptions" FORCE ROW LEVEL SECURITY;

-- Subscriptions are only reachable through the server's push scope.
CREATE POLICY "push_subscriptions_all" ON "push_subscriptions"
  FOR ALL USING (app_push()) WITH CHECK (app_push());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_push() TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "push_subscriptions" TO app_rls;
  END IF;
END
$$;
