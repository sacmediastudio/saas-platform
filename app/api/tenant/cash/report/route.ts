import { NextRequest } from "next/server";
import { handleCashReport } from "@/lib/cash";
import { orderPaymentOptions } from "@/lib/order-payments";

export const OPTIONS = orderPaymentOptions;

export async function POST(req: NextRequest) {
  return handleCashReport(req);
}
