-- AlterTable defaults for School branding
ALTER TABLE "School" ALTER COLUMN "code" SET DEFAULT 'VSW';
ALTER TABLE "School" ALTER COLUMN "address" SET DEFAULT 'The Vanguard School Work Station, Nigeria';

-- Update existing School record & welcome announcement text in-place while preserving IDs and user logins
UPDATE "School"
SET
  "name" = 'The Vanguard School Work Station',
  "code" = 'VSW',
  "address" = '15 Vanguard Drive, Avu, Owerri / Lagos, Nigeria'
WHERE "id" = 'pearl-ville-sec-1'
  OR "name" = 'Pearl Ville Secondary School';

UPDATE "Announcement"
SET
  "body" = REPLACE("body", 'Pearl Ville Secondary School', 'The Vanguard School Work Station')
WHERE "body" LIKE '%Pearl Ville Secondary School%';
