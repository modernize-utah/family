-- How a directory person is connected to a household member, such as a niece through a sister.

ALTER TABLE "extended_family_contact_relationships"
  ADD COLUMN "related_through" TEXT NOT NULL DEFAULT '';
