-- AlterTable
ALTER TABLE "employees" ADD COLUMN "hiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "weighing_records" ADD COLUMN "scalePhotoUrl" TEXT;

-- CreateTable
CREATE TABLE "employee_shifts" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "employee_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_shifts_userId_startedAt_idx" ON "employee_shifts"("userId", "startedAt");

-- One open shift per employee
CREATE UNIQUE INDEX "employee_shifts_one_open" ON "employee_shifts"("userId") WHERE "endedAt" IS NULL;

-- AddForeignKey
ALTER TABLE "employee_shifts" ADD CONSTRAINT "employee_shifts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "employees"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rollback: DROP TABLE "employee_shifts"; ALTER TABLE "weighing_records" DROP COLUMN "scalePhotoUrl"; ALTER TABLE "employees" DROP COLUMN "hiredAt";
