import { NextRequest } from "next/server";
import { handleAddItems } from "@/lib/order-edit";
import { orderPaymentOptions } from "@/lib/order-payments";

export async function OPTIONS() {
  return orderPaymentOptions();
}

// POST /api/tenant/menu-orders/[id]/items — ver lib/order-edit.ts.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  return handleAddItems(req, params.id);
}
