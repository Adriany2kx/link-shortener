-- Preserve all existing links and their related analytics in the single workspace.
INSERT INTO "User" (id) VALUES ('local-workspace') ON CONFLICT (id) DO NOTHING;
UPDATE "Link" SET "ownerId" = 'local-workspace';
