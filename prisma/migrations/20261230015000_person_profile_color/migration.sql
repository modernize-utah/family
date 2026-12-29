-- The color a person chooses to be identified by. It lives on the person row so
-- members without an account can have one too.
ALTER TABLE "persons" ADD COLUMN "profile_color" TEXT;
