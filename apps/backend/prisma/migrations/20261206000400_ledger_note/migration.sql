-- Why an admin added or took points. The ledger stays append-only (the trigger only blocks UPDATE and DELETE).
ALTER TABLE "points_ledger" ADD COLUMN "note" TEXT;

-- Rollback: ALTER TABLE "points_ledger" DROP COLUMN "note";
