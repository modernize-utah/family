-- Store the Modernize Utah username after a parent creates a child account.

ALTER TABLE "persons" ADD COLUMN IF NOT EXISTS "username" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "persons_username_key" ON "persons"("username");
