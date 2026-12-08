import { NextRequest } from "next/server";
import { handleCashMovement } from "@/lib/cash";
import { orderPaymentOptions } from "@/lib/order-payments";

export const OPTIONS = orderPaymentOptions;

export async function POST(req: NextRequest) {
  return handleCashMovement(req);
}
