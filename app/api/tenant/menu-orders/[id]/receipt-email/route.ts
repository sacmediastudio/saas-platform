import { NextRequest } from "next/server";
import { handleReceiptEmail } from "@/lib/sales";
import { orderPaymentOptions } from "@/lib/order-payments";

// POST /api/tenant/menu-orders/[id]/receipt-email — envía el recibo por correo.
export const OPTIONS = orderPaymentOptions;

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  return handleReceiptEmail(req, params.id);
}
