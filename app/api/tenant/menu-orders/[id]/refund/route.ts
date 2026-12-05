import { NextRequest } from "next/server";
import { handleRefund } from "@/lib/sales";
import { orderPaymentOptions } from "@/lib/order-payments";

// POST /api/tenant/menu-orders/[id]/refund — reembolso con código de administrador.
export const OPTIONS = orderPaymentOptions;

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  return handleRefund(req, params.id);
}
