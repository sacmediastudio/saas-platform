import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { requireTenant, requirePermission } from "./auth";
import { requireModuleEnabled } from "./modules";
import { withAuthErrors } from "./api-route";

// Zertoo Orders (orders.zertoo.app / la app nativa) llama a estas rutas;
// mismo patrón CORS que el resto de /api/tenant/* de Orders.
const ALLOWED_ORIGIN = process.env.ORDERS_APP_ORIGIN || "https://orders.zertoo.app";
export const ORDER_PAYMENT_CORS = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Credentials": "true",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function orderPaymentOptions() {
  return new NextResponse(null, { status: 204, headers: ORDER_PAYMENT_CORS });
}

const EPSILON = 0.01;

const paymentsSchema = z.object({
  payments: z
    .array(
      z.object({
        method: z.enum(["CASH", "CARD", "TRANSFER"]),
        amount: z.number().positive(),
        // Propina voluntaria que deja el cliente con esta parte, en el mismo
        // método. Va aparte del monto: no cuenta para el total del pedido.
        tipAmount: z.number().min(0).max(1_000_000).optional(),
        // Solo efectivo: lo que entregó el cliente, ya con la propina (para
        // calcular el cambio).
        tendered: z.number().positive().optional(),
      })
    )
    // Vacío solo para cerrar una cuenta en 0 (un premio): no hay nada que cobrar.
    .max(20),
});

export function orderJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: ORDER_PAYMENT_CORS });
}

/**
 * Bloquea la fila del pedido hasta que termine la transacción: cobrar y
 * eliminar productos a la vez se hacen uno después del otro, y cada uno
 * lee el total y los cobros ya actualizados.
 */
export async function lockOrder(tx: Prisma.TransactionClient, orderId: string) {
  await tx.$queryRaw`SELECT "id" FROM "menu_orders" WHERE "id" = ${orderId} FOR UPDATE`;
}

// Una mesa la cobra quien tiene WAITER; un pedido de pickup/delivery,
// quien tiene ORDERS (no hay mesero de por medio).
// `salesToo`: también vale ORDERS en una mesa (reimprimir desde Ventas o enviar
// a «Cuentas abiertas»). Una cuenta abierta la atiende cualquiera de los dos.
export async function requireOrderAccess(orderId: string, { salesToo = false } = {}) {
  const base = await requireTenant();
  const order = await db.menuOrder.findFirst({
    where: { id: orderId, tenantId: base.tenantId },
    include: { payments: true },
  });
  if (!order) return { ok: false as const, response: orderJson({ error: "Pedido no encontrado" }, 404) };
  const permission = order.fulfillment === "DINE_IN" ? "WAITER" : "ORDERS";
  const session = salesToo || order.parkedAt
    ? await requirePermission("ORDERS").catch(() => requirePermission(permission))
    : await requirePermission(permission);
  await requireModuleEnabled(session.tenantId, "ORDERS");
  return { ok: true as const, session, order };
}

/**
 * POST .../payments — cobra un pedido (cualquier tipo). Una sola llamada
 * sirve para pagar todo con una forma de pago o para un split (cada parte
 * llama por separado, es aditivo contra lo ya cobrado). Al llegar al
 * total queda pagado, con el recibo en cola de impresión, y se completa
 * (salvo «para llevar» sin entregar). Ningún pedido puede completarse sin
 * estar pagado (ver el candado de PATCH /api/menu-orders/[id]).
 */
export function handleOrderPayment(req: NextRequest, orderId: string) {
  return withAuthErrors(async () => {
    const parsed = paymentsSchema.safeParse(await req.json());
    if (!parsed.success) return orderJson({ error: "Datos inválidos" }, 400);

    const access = await requireOrderAccess(orderId);
    if (!access.ok) return access.response;

    for (const p of parsed.data.payments) {
      if (p.tendered !== undefined && (p.method !== "CASH" || p.tendered < p.amount + (p.tipAmount ?? 0) - EPSILON)) {
        return orderJson({ error: "El efectivo recibido no puede ser menor al monto." }, 400);
      }
    }

    const newAmount = parsed.data.payments.reduce((sum, p) => sum + p.amount, 0);
    const result = await db.$transaction(async (tx) => {
      // El total y lo ya cobrado se leen con la fila bloqueada: pueden haber
      // cambiado desde otro equipo.
      await lockOrder(tx, orderId);
      const order = await tx.menuOrder.findUniqueOrThrow({ where: { id: orderId }, include: { payments: true } });

      if (order.paidAt) return { error: "Este pedido ya está pagado." };
      if (order.status === "REJECTED" || order.status === "CANCELLED") return { error: "Este pedido ya no está activo." };
      const alreadyPaid = order.payments.reduce((sum, p) => sum + p.amount, 0);
      if (alreadyPaid + newAmount > order.total + EPSILON) return { error: "El monto supera el total del pedido." };
      if (parsed.data.payments.length === 0 && order.total > EPSILON) return { error: "Falta el pago de este pedido." };

      const fullyPaid = alreadyPaid + newAmount >= order.total - EPSILON;
      // «Para llevar» se puede cobrar antes de prepararlo: queda pagado pero
      // sigue abierto hasta que se entrega. El resto se cierra al cobrarse.
      const isTakeout = order.fulfillment === "TAKEOUT";
      const closed = { status: "COMPLETED" as const, completedAt: new Date() };

      if (parsed.data.payments.length > 0) await tx.orderPayment.createMany({
        data: parsed.data.payments.map((p) => ({
          orderId: order.id,
          method: p.method,
          amount: p.amount,
          // En centavos: la propina se suma en el cierre de caja y en los reportes.
          tipAmount: Math.round((p.tipAmount ?? 0) * 100) / 100,
          tendered: p.method === "CASH" ? p.tendered ?? null : null,
        })),
      });
      if (fullyPaid && isTakeout) {
        // Si ya estaba listo, se lo está llevando ahora.
        await tx.menuOrder.updateMany({ where: { id: order.id, status: "READY" }, data: closed });
      }
      return {
        order: await tx.menuOrder.update({
          where: { id: order.id },
          data: fullyPaid ? { paidAt: new Date(), receiptPrintPending: true, ...(isTakeout ? {} : closed) } : {},
          include: { items: true, payments: true },
        }),
      };
    });

    if ("error" in result) return orderJson({ error: result.error }, 400);
    return orderJson({ order: result.order });
  }, ORDER_PAYMENT_CORS);
}

/** POST .../receipt-print — vuelve a poner en cola el recibo de un pedido ya pagado. */
export function handleReceiptReprint(orderId: string) {
  return withAuthErrors(async () => {
    const access = await requireOrderAccess(orderId, { salesToo: true });
    if (!access.ok) return access.response;
    if (!access.order.paidAt) return orderJson({ error: "El pedido todavía no está pagado." }, 400);

    await db.menuOrder.update({ where: { id: orderId }, data: { receiptPrintPending: true } });
    return orderJson({ ok: true });
  }, ORDER_PAYMENT_CORS);
}
