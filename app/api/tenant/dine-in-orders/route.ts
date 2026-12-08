import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { requireModuleEnabled } from "@/lib/modules";
import { buildOrderItems } from "@/lib/order-builder";
import { withAuthErrors } from "@/lib/api-route";
import { userName } from "@/lib/order-opener";

// Zertoo Waiter (orders.zertoo.app) llama a esto cross-origin cuando un
// mesero manda un pedido a cocina — misma cookie de sesión compartida
// de `.zertoo.app` que ya usa el resto de Fase 1/2.
const ALLOWED_ORIGIN = process.env.ORDERS_APP_ORIGIN || "https://orders.zertoo.app";
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Credentials": "true",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

const OPEN_STATUSES = ["NEW", "ACCEPTED", "PREPARING", "READY"] as const;

const schema = z.object({
  tableId: z.string().min(1),
  waiterId: z.string().min(1),
  notes: z.string().max(300).optional(),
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

// POST /api/tenant/dine-in-orders — "Enviar a cocina" desde Zertoo
// Waiter (Fase 2). A diferencia de /api/public/menu-orders (que un
// cliente arma solo, sin identidad de staff), acá el pedido lo arma un
// mesero ya "fichado" con su PIN — llega directo en preparación (un
// mesero tipeándolo YA es la aceptación, no hace falta que alguien más
// lo revise en "Nuevos"), sin avisos por WhatsApp al cliente (no hay
// teléfono real) ni al negocio (el mesero que lo creó ya lo sabe).
export async function POST(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await requirePermission("WAITER");
    await requireModuleEnabled(session.tenantId, "ORDERS");

    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400, headers: CORS_HEADERS });
    }
    const data = parsed.data;

    const table = await db.restaurantTable.findFirst({ where: { id: data.tableId, tenantId: session.tenantId } });
    if (!table) return NextResponse.json({ error: "Mesa no encontrada" }, { status: 400, headers: CORS_HEADERS });

    // El "fichado" (PIN) pasa del lado de Zertoo Waiter, pero el
    // waiterId que llega acá se valida de nuevo del lado del servidor:
    // tiene que ser un User real de este tenant con permiso WAITER —
    // nunca se confía ciegamente en lo que mande el cliente.
    const waiter = await db.user.findFirst({ where: { id: data.waiterId, tenantId: session.tenantId } });
    if (!waiter || (waiter.role !== "OWNER" && !waiter.permissions.includes("WAITER"))) {
      return NextResponse.json({ error: "Mesero inválido" }, { status: 400, headers: CORS_HEADERS });
    }

    const built = await buildOrderItems(session.tenantId, data.items);
    if (!built.ok) {
      return NextResponse.json({ error: built.error }, { status: 400, headers: CORS_HEADERS });
    }

    // Una mesa mantiene UNA sola cuenta abierta por visita — si ya hay
    // un pedido DINE_IN sin cobrar para esta mesa, los platos nuevos se
    // suman a ESE pedido en vez de crear uno nuevo (así el mesero puede
    // volver a la mesa y seguir agregando hasta que se cobre). Una vez
    // cobrada (status COMPLETED), deja de contar como "abierta" y la
    // próxima visita arma un pedido nuevo solo, sin lógica extra acá.
    const existingOrder = await db.menuOrder.findFirst({
      where: {
        tenantId: session.tenantId,
        tableId: table.id,
        fulfillment: "DINE_IN",
        status: { in: [...OPEN_STATUSES] },
      },
    });

    if (existingOrder) {
      const previousName =
        !existingOrder.openedByName && existingOrder.waiterId ? await userName(session.tenantId, existingOrder.waiterId) : null;
      const order = await db.$transaction(async (tx) => {
        // Se suma sobre el total actual y solo si la cuenta sigue abierta:
        // entretanto pueden haber eliminado un producto o haberla cobrado.
        const updated = await tx.menuOrder.updateMany({
          where: { id: existingOrder.id, tableId: table.id, paidAt: null, status: { in: [...OPEN_STATUSES] } },
          data: {
            waiterId: waiter.id,
            // Cuentas abiertas antes de guardar este dato: se conserva a quien la tenía.
            openedByName: existingOrder.openedByName ?? previousName ?? waiter.name,
            subtotal: { increment: built.subtotal },
            total: { increment: built.subtotal },
            notes: data.notes ? [existingOrder.notes, data.notes].filter(Boolean).join(" / ") : undefined,
          },
        });
        if (updated.count === 0) return null;
        await tx.menuOrderItem.createMany({
          data: built.items.map((i) => ({ ...i, orderId: existingOrder.id })),
        });
        // /api/print-bridge/jobs solo mira ACCEPTED/PREPARING — si el pedido
        // ya estaba en READY, hay que devolverlo para atrás o las líneas
        // nuevas (printedAt null) nunca se imprimirían.
        await tx.menuOrder.updateMany({
          where: { id: existingOrder.id, status: "READY" },
          data: { status: "PREPARING", preparingAt: new Date(), readyAt: null },
        });
        return tx.menuOrder.findUnique({ where: { id: existingOrder.id }, include: { items: true } });
      });
      if (!order) {
        return NextResponse.json(
          { error: "La cuenta de la mesa cambió mientras enviabas. Revísala e intenta de nuevo." },
          { status: 409, headers: CORS_HEADERS }
        );
      }
      return NextResponse.json({ order }, { status: 200, headers: CORS_HEADERS });
    }

    const order = await db.menuOrder.create({
      data: {
        tenantId: session.tenantId,
        tableId: table.id,
        waiterId: waiter.id,
        openedByName: waiter.name,
        fulfillment: "DINE_IN",
        customerName: table.name,
        customerEmail: "",
        customerPhone: "",
        notes: data.notes,
        status: "PREPARING",
        acceptedAt: new Date(),
        preparingAt: new Date(),
        subtotal: built.subtotal,
        deliveryFee: 0,
        total: built.subtotal,
        items: { create: built.items },
      },
      include: { items: true },
    });

    return NextResponse.json({ order }, { status: 201, headers: CORS_HEADERS });
  }, CORS_HEADERS);
}
