import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { requireModuleEnabled } from "@/lib/modules";
import { withAuthErrors } from "@/lib/api-route";
import { checkAdminPin } from "@/lib/admin-pin";
import { lockOrder, ORDER_PAYMENT_CORS } from "@/lib/order-payments";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ORDER_PAYMENT_CORS });
}

const schema = z.object({ pin: z.string().regex(/^\d{4}$/) });
const OPEN_STATUSES: string[] = ["NEW", "ACCEPTED", "PREPARING", "READY"];
const STILL_COOKING_MS = 12 * 60 * 60_000;

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: ORDER_PAYMENT_CORS });
}

// POST /api/tenant/menu-orders/[id]/discard — elimina una cuenta abierta que
// no se va a cobrar. Pide el código (PIN de 4 dígitos)
// de un administrador del negocio (un usuario OWNER con PIN asignado
// desde Equipo), no el de quien tiene la tablet en la mano: así un
// empleado no puede borrar pedidos por su cuenta.
//
// No borra la fila: la pasa a CANCELLED, igual que cancelar desde el
// panel. Así sigue en el historial y en los reportes, y desaparece del
// tablero (que solo muestra NEW..READY). Sirve para cualquier cuenta abierta,
// de mesa o no, mientras no tenga ningún cobro registrado.
//
// Los errores del PIN devuelven 400 (no 401) a propósito: la app nativa
// trata cualquier 401 como "sesión vencida" y cierra sesión. Cada
// respuesta de error lleva un `code` estable para que la app la muestre
// en el idioma del dispositivo.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  return withAuthErrors(async () => {
    const session = await requirePermission("ORDERS");
    await requireModuleEnabled(session.tenantId, "ORDERS");

    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Código inválido", code: "INVALID_PIN_FORMAT" }, 400);

    const admin = await checkAdminPin(session.tenantId, session.userId, parsed.data.pin);
    if (!admin.ok) {
      return NextResponse.json(
        { error: admin.error, code: admin.code },
        { status: admin.status, headers: { ...ORDER_PAYMENT_CORS, ...(admin.retryAfterSeconds ? { "Retry-After": String(admin.retryAfterSeconds) } : {}) } }
      );
    }

    // Con la fila bloqueada: nadie puede cobrar la cuenta mientras se elimina.
    const problem = await db.$transaction(async (tx) => {
      await lockOrder(tx, params.id);
      const order = await tx.menuOrder.findFirst({
        where: { id: params.id, tenantId: session.tenantId },
        include: { items: true, payments: { select: { id: true } } },
      });
      if (!order) return { error: "Pedido no encontrado", code: "NOT_FOUND", status: 404 };
      if (!OPEN_STATUSES.includes(order.status)) return { error: "Esta cuenta ya está cerrada.", code: "NOT_OPEN", status: 400 };
      if (order.paidAt || order.payments.length > 0) {
        return { error: "Este pedido ya tiene cobros registrados y no se puede descartar.", code: "HAS_PAYMENTS", status: 400 };
      }

      // Queda registrado qué se eliminó y quién lo autorizó. El ticket de
      // «anulado» solo se imprime si la cocina todavía puede estar con él: en
      // preparación y reciente. Lo que ya está listo o es de otro día, no.
      const now = new Date();
      const cooking =
        (order.status === "ACCEPTED" || order.status === "PREPARING") && now.getTime() - order.createdAt.getTime() < STILL_COOKING_MS;
      const printers = await tx.printer.findMany({ where: { tenantId: session.tenantId }, select: { stationId: true } });
      const withPrinter = new Set(printers.map((p) => p.stationId));
      await tx.orderItemVoid.createMany({
        data: order.items.map((i) => ({
          tenantId: session.tenantId,
          orderId: order.id,
          name: i.name,
          price: i.price,
          quantity: i.quantity,
          addOns: i.addOns ?? undefined,
          notes: i.notes,
          stationId: i.stationId,
          approvedById: admin.adminId,
          requestedById: session.userId,
          printedAt: cooking && i.stationId && withPrinter.has(i.stationId) ? null : now,
        })),
      });
      await tx.menuOrder.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
      return null;
    });
    if (problem) return json({ error: problem.error, code: problem.code }, problem.status);
    return json({ ok: true });
  }, ORDER_PAYMENT_CORS);
}
