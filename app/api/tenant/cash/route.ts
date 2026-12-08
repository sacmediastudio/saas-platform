import { handleCashStatus } from "@/lib/cash";
import { orderPaymentOptions } from "@/lib/order-payments";

// GET /api/tenant/cash — la caja abierta, si hay.
export const dynamic = "force-dynamic";
export const OPTIONS = orderPaymentOptions;

export async function GET() {
  return handleCashStatus();
}
