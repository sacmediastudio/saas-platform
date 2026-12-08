import { NextRequest } from "next/server";
import { orderPaymentOptions } from "@/lib/order-payments";
import { handleMergeAccounts } from "@/lib/open-accounts";

export function OPTIONS() {
  return orderPaymentOptions();
}

export function POST(req: NextRequest) {
  return handleMergeAccounts(req);
}
