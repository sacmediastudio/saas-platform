-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "loyaltyReceiptQr" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "loyalty_cards" ADD COLUMN     "marketingConsentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "loyalty_claims" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "visitAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "claimedAt" TIMESTAMP(3),
    "cardId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_claims_orderId_key" ON "loyalty_claims"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_claims_code_key" ON "loyalty_claims"("code");

-- CreateIndex
CREATE INDEX "loyalty_claims_tenantId_createdAt_idx" ON "loyalty_claims"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "loyalty_claims_cardId_idx" ON "loyalty_claims"("cardId");

-- AddForeignKey
ALTER TABLE "loyalty_claims" ADD CONSTRAINT "loyalty_claims_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_claims" ADD CONSTRAINT "loyalty_claims_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "menu_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_claims" ADD CONSTRAINT "loyalty_claims_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "loyalty_cards"("id") ON DELETE SET NULL ON UPDATE CASCADE;

