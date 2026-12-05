import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePrintBridgeAuth } from "@/lib/print-bridge-auth";
import { withAuthErrors } from "@/lib/api-route";
import { splitPrintAcks } from "@/lib/print-ticket-ack";

const schema = z.object({ orderIds: z.array(z.string()).min(1).max(50) });

// POST /api/print-bridge/ack-receipts — el Print Bridge confirma qué
// recibos (y tickets dibujados) salieron impresos, para que el próximo
// polling no los repita.
export async function POST(req: Request) {
  return withAuthErrors(async () => {
    const tenantId = await requirePrintBridgeAuth(req);
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });

    const { itemIds, receiptOrderIds } = splitPrintAcks(parsed.data.orderIds);
    const [receipts, items, voids] = await Promise.all([
      db.menuOrder.updateMany({
        where: { id: { in: receiptOrderIds }, tenantId },
        data: { receiptPrintPending: false },
      }),
      db.menuOrderItem.updateMany({
        where: { id: { in: itemIds }, order: { tenantId } },
        data: { printedAt: new Date() },
      }),
      db.orderItemVoid.updateMany({ where: { id: { in: itemIds }, tenantId }, data: { printedAt: new Date() } }),
    ]);
    return NextResponse.json({ acknowledged: receipts.count + items.count + voids.count });
  });
}
