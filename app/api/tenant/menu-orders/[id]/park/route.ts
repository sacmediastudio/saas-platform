import { NextRequest } from "next/server";
import { orderPaymentOptions } from "@/lib/order-payments";
import { handlePark } from "@/lib/open-accounts";

export function OPTIONS() {
  return orderPaymentOptions();
}

export function POST(req: NextRequest, { params }: { params: { id: string } }) {
  return handlePark(req, params.id);
}
