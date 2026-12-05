import { handleSalesToday } from "@/lib/sales";
import { orderPaymentOptions } from "@/lib/order-payments";

// GET /api/tenant/sales — recibos de las ventas del día.
export const dynamic = "force-dynamic";
export const OPTIONS = orderPaymentOptions;

export async function GET() {
  return handleSalesToday();
}
