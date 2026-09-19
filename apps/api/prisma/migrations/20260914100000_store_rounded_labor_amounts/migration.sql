ALTER TABLE "work_entries" ADD COLUMN "amount" DECIMAL(18,2);

UPDATE "work_entries"
SET "amount" = ROUND("hours" * "hourlyRate", 0);

ALTER TABLE "work_entries" ALTER COLUMN "amount" SET NOT NULL;
