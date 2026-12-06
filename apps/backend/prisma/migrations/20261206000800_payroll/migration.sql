-- CreateEnum
CREATE TYPE "PayMode" AS ENUM ('monthly', 'per_shift', 'per_kg');

-- CreateEnum
CREATE TYPE "PayAdjustmentKind" AS ENUM ('bonus', 'deduction');

-- CreateTable
CREATE TABLE "pay_profiles" (
    "userId" INTEGER NOT NULL,
    "mode" "PayMode" NOT NULL,
    "monthlySalary" DECIMAL(12,2),
    "rate" DECIMAL(10,2),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pay_profiles_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "pay_adjustments" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "kind" "PayAdjustmentKind" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pay_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_payments" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" TEXT NOT NULL,
    "note" TEXT,
    "receiptUrl" TEXT,
    "periodFrom" DATE NOT NULL,
    "periodTo" DATE NOT NULL,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pay_adjustments_userId_createdAt_idx" ON "pay_adjustments"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "payroll_payments_userId_createdAt_idx" ON "payroll_payments"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "pay_profiles" ADD CONSTRAINT "pay_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rollback: DROP TABLE "payroll_payments"; DROP TABLE "pay_adjustments"; DROP TABLE "pay_profiles"; DROP TYPE "PayAdjustmentKind"; DROP TYPE "PayMode";
