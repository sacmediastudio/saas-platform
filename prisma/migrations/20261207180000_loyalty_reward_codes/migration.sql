-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "loyaltyRewardCodes" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "loyaltyRewardDescription" TEXT,
ADD COLUMN     "loyaltyRewardImageUrl" TEXT,
ADD COLUMN     "loyaltyRewardItem" TEXT,
ADD COLUMN     "loyaltyRewardStationId" TEXT;

-- CreateTable
CREATE TABLE "loyalty_rewards" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "imageUrl" TEXT,
    "language" TEXT NOT NULL DEFAULT 'es',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "remindedAt" TIMESTAMP(3),
    "orderItemId" TEXT,
    "redeemedAt" TIMESTAMP(3),
    "redeemedById" TEXT,

    CONSTRAINT "loyalty_rewards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_rewards_code_key" ON "loyalty_rewards"("code");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_rewards_orderItemId_key" ON "loyalty_rewards"("orderItemId");

-- CreateIndex
CREATE INDEX "loyalty_rewards_tenantId_idx" ON "loyalty_rewards"("tenantId");

-- CreateIndex
CREATE INDEX "loyalty_rewards_cardId_idx" ON "loyalty_rewards"("cardId");

-- CreateIndex
CREATE INDEX "loyalty_rewards_expiresAt_idx" ON "loyalty_rewards"("expiresAt");

-- AddForeignKey
ALTER TABLE "loyalty_rewards" ADD CONSTRAINT "loyalty_rewards_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_rewards" ADD CONSTRAINT "loyalty_rewards_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "loyalty_cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_rewards" ADD CONSTRAINT "loyalty_rewards_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "menu_order_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

