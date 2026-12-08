import { NextRequest } from "next/server";
import { orderPaymentOptions } from "@/lib/order-payments";
import { handleCreateAccount } from "@/lib/open-accounts";

export function OPTIONS() {
  return orderPaymentOptions();
}

export function POST(req: NextRequest) {
  return handleCreateAccount(req);
}
