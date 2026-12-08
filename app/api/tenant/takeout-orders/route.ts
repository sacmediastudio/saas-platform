import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { requireModuleEnabled } from "@/lib/modules";
import { buildOrderItems } from "@/lib/order-builder";
import { withAuthErrors } from "@/lib/api-route";
import { userName } from "@/lib/order-opener";
import { ORDER_PAYMENT_CORS, orderJson as json } from "@/lib/order-payments";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ORDER_PAYMENT_CORS });
}

const schema = z.object({
  customerName: z.string().trim().min(1).max(60),
  // Quién lo tomó, si hay un mesero fichado en la tablet.
  waiterId: z.string().min(1).optional(),
  notes: z.string().trim().max(300).optional(),
  items: z
    .array(
      z.object({
        menuItemId: z.string(),
        quantity: z.number().int().min(1).max(50),
        addOnIds: z.array(z.string()).max(20).optional(),
        notes: z.string().max(200).optional(),
      })
    )
    .min(1)
    .max(50),
});

// POST /api/tenant/takeout-orders — pedido «para llevar» que el equipo toma
// en la caja. Igual que en mesa, entra directo en preparación (tomarlo ya es
// aceptarlo) y no hay avisos por WhatsApp: el cliente está en el local.
export async function POST(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await requirePermission("ORDERS");
    await requireModuleEnabled(session.tenantId, "ORDERS");

    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Datos inválidos", code: "INVALID" }, 400);
    const data = parsed.data;

    const waiter = data.waiterId
      ? await db.user.findFirst({ where: { id: data.waiterId, tenantId: session.tenantId }, select: { id: true } })
      : null;

    const built = await buildOrderItems(session.tenantId, data.items);
    if (!built.ok) return json({ error: built.error, code: "ITEM_UNAVAILABLE" }, 400);

    const now = new Date();
    const order = await db.menuOrder.create({
      data: {
        tenantId: session.tenantId,
        waiterId: waiter?.id ?? null,
        openedByName: await userName(session.tenantId, waiter?.id ?? session.userId),
        fulfillment: "TAKEOUT",
        customerName: data.customerName,
        customerEmail: "",
        customerPhone: "",
        notes: data.notes || null,
        status: "PREPARING",
        acceptedAt: now,
        preparingAt: now,
        subtotal: built.subtotal,
        deliveryFee: 0,
        total: built.subtotal,
        items: { create: built.items },
      },
      include: { items: true, payments: true },
    });

    return json({ order }, 201);
  }, ORDER_PAYMENT_CORS);
}
