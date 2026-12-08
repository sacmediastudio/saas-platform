import { NextRequest } from "next/server";
import { handleCashClose } from "@/lib/cash";
import { orderPaymentOptions } from "@/lib/order-payments";

export const OPTIONS = orderPaymentOptions;

export async function POST(req: NextRequest) {
  return handleCashClose(req);
}
