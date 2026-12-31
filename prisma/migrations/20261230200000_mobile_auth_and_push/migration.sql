CREATE TABLE "mobile_auth_codes" (
    "id" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "redirect_uri" TEXT NOT NULL,
    "code_challenge" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mobile_auth_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mobile_sessions" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "refresh_hash" TEXT NOT NULL,
    "previous_refresh_hash" TEXT,
    "rotated_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mobile_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mobile_push_devices" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "session_id" TEXT,
    "mobile_session_id" TEXT,
    "token" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mobile_push_devices_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mobile_push_devices_owner_check" CHECK (("session_id" IS NULL) <> ("mobile_session_id" IS NULL)),
    CONSTRAINT "mobile_push_devices_platform_check" CHECK ("platform" IN ('ios', 'android'))
);

CREATE UNIQUE INDEX "mobile_auth_codes_hash_key" ON "mobile_auth_codes"("hash");
CREATE INDEX "mobile_auth_codes_user_id_idx" ON "mobile_auth_codes"("user_id");
CREATE UNIQUE INDEX "mobile_sessions_refresh_hash_key" ON "mobile_sessions"("refresh_hash");
CREATE INDEX "mobile_sessions_user_id_idx" ON "mobile_sessions"("user_id");
CREATE INDEX "mobile_sessions_previous_refresh_hash_idx" ON "mobile_sessions"("previous_refresh_hash");
CREATE UNIQUE INDEX "mobile_push_devices_token_key" ON "mobile_push_devices"("token");
CREATE INDEX "mobile_push_devices_person_id_idx" ON "mobile_push_devices"("person_id");
CREATE INDEX "mobile_push_devices_user_id_idx" ON "mobile_push_devices"("user_id");
CREATE INDEX "mobile_push_devices_session_id_idx" ON "mobile_push_devices"("session_id");
CREATE INDEX "mobile_push_devices_mobile_session_id_idx" ON "mobile_push_devices"("mobile_session_id");

ALTER TABLE "mobile_auth_codes" ADD CONSTRAINT "mobile_auth_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mobile_sessions" ADD CONSTRAINT "mobile_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mobile_push_devices" ADD CONSTRAINT "mobile_push_devices_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mobile_push_devices" ADD CONSTRAINT "mobile_push_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- Ending either kind of sign-in stops delivery to that device.
ALTER TABLE "mobile_push_devices" ADD CONSTRAINT "mobile_push_devices_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mobile_push_devices" ADD CONSTRAINT "mobile_push_devices_mobile_session_id_fkey" FOREIGN KEY ("mobile_session_id") REFERENCES "mobile_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION app_mobile_auth() RETURNS BOOLEAN AS $$
  SELECT COALESCE(current_setting('app.mobile_auth', true) = '1', false);
$$ LANGUAGE sql STABLE;

ALTER TABLE "mobile_auth_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mobile_auth_codes" FORCE ROW LEVEL SECURITY;
ALTER TABLE "mobile_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mobile_sessions" FORCE ROW LEVEL SECURITY;
ALTER TABLE "mobile_push_devices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mobile_push_devices" FORCE ROW LEVEL SECURITY;

CREATE POLICY "mobile_auth_codes_all" ON "mobile_auth_codes"
  FOR ALL USING (app_mobile_auth()) WITH CHECK (app_mobile_auth());
CREATE POLICY "mobile_sessions_all" ON "mobile_sessions"
  FOR ALL USING (app_mobile_auth()) WITH CHECK (app_mobile_auth());
CREATE POLICY "mobile_push_devices_all" ON "mobile_push_devices"
  FOR ALL USING (app_push()) WITH CHECK (app_push());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    GRANT EXECUTE ON FUNCTION app_mobile_auth() TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "mobile_auth_codes" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "mobile_sessions" TO app_rls;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "mobile_push_devices" TO app_rls;
  END IF;
END
$$;
