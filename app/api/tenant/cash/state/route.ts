import { handleCashState } from "@/lib/cash";
import { orderPaymentOptions } from "@/lib/order-payments";

// GET /api/tenant/cash/state — ¿hay caja abierta? Sin montos.
export const dynamic = "force-dynamic";
export const OPTIONS = orderPaymentOptions;

export async function GET() {
  return handleCashState();
}
