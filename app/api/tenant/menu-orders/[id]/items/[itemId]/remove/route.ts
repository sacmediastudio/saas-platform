import { NextRequest } from "next/server";
import { handleRemoveItem } from "@/lib/order-edit";
import { orderPaymentOptions } from "@/lib/order-payments";

export async function OPTIONS() {
  return orderPaymentOptions();
}

// POST /api/tenant/menu-orders/[id]/items/[itemId]/remove — ver lib/order-edit.ts.
export async function POST(req: NextRequest, { params }: { params: { id: string; itemId: string } }) {
  return handleRemoveItem(req, params.id, params.itemId);
}
