ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "superAdmin" BOOLEAN NOT NULL DEFAULT false;

-- Установщик и вторая учётка с тем же ФИО. Остальные админы флаг не получают.
UPDATE "User" AS u
SET "superAdmin" = true
WHERE NOT EXISTS (SELECT 1 FROM "User" WHERE "superAdmin" = true)
  AND u.id IN (
    SELECT candidate.id
    FROM "User" AS candidate
    CROSS JOIN LATERAL (
      SELECT id, "firstName", "lastName", "patronymic"
      FROM "User"
      WHERE role = 'ADMIN' AND active = true
      ORDER BY "createdAt" ASC
      LIMIT 1
    ) AS first
    WHERE candidate.role = 'ADMIN'
      AND candidate.active = true
      AND (
        candidate.id = first.id
        OR (
          btrim(first."lastName") <> ''
          AND candidate."firstName" = first."firstName"
          AND candidate."lastName" = first."lastName"
          AND candidate."patronymic" = first."patronymic"
        )
      )
  );
