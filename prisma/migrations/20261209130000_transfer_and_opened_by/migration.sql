-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'TRANSFER';

-- AlterTable
ALTER TABLE "menu_orders" ADD COLUMN "openedByName" TEXT;
