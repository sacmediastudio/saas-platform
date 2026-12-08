import { NextRequest } from "next/server";
import { handleCashOpen } from "@/lib/cash";
import { orderPaymentOptions } from "@/lib/order-payments";

export const OPTIONS = orderPaymentOptions;

export async function POST(req: NextRequest) {
  return handleCashOpen(req);
}
