-- Calendar events can be stored in Family alone, with no Google source.

ALTER TABLE "calendar_events"
  ALTER COLUMN "source_id" DROP NOT NULL,
  ALTER COLUMN "google_event_id" DROP NOT NULL;

ALTER TABLE "calendar_events"
  ADD CONSTRAINT "calendar_events_google_link_check"
  CHECK (("source_id" IS NULL) = ("google_event_id" IS NULL));
