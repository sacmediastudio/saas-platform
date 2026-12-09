import { NextRequest } from "next/server";
import { handleCashPin } from "@/lib/cash";
import { orderPaymentOptions } from "@/lib/order-payments";

// POST /api/tenant/cash/pin — ¿de quién es este PIN? Antes de abrir la caja.
export const OPTIONS = orderPaymentOptions;

export async function POST(req: NextRequest) {
  return handleCashPin(req);
}
