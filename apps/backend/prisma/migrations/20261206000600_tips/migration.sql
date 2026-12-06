-- CreateEnum
CREATE TYPE "TipAudience" AS ENUM ('all', 'citizen', 'business');

-- CreateTable
CREATE TABLE "tips" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audience" "TipAudience" NOT NULL DEFAULT 'all',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tips_isActive_audience_idx" ON "tips"("isActive", "audience");

-- Rollback: DROP TABLE "tips"; DROP TYPE "TipAudience";
