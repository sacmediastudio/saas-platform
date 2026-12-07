-- CreateEnum
CREATE TYPE "LoyaltyVisitType" AS ENUM ('STAMP', 'REDEEM');

-- CreateTable
CREATE TABLE "loyalty_visits" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "type" "LoyaltyVisitType" NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_visits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "loyalty_visits_tenantId_createdAt_idx" ON "loyalty_visits"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "loyalty_visits_cardId_createdAt_idx" ON "loyalty_visits"("cardId", "createdAt");

-- AddForeignKey
ALTER TABLE "loyalty_visits" ADD CONSTRAINT "loyalty_visits_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_visits" ADD CONSTRAINT "loyalty_visits_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "loyalty_cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

