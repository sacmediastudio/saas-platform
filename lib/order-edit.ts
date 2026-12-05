import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "./db";
import { withAuthErrors } from "./api-route";
import { buildOrderItems } from "./order-builder";
import { checkAdminPin } from "./admin-pin";
import { ORDER_PAYMENT_CORS, lockOrder, orderJson as json, requireOrderAccess } from "./order-payments";

// Editar una cuenta abierta (mesa, pickup o delivery) mientras no esté
// cobrada. Agregar productos lo puede hacer cualquiera que atienda el
// pedido; eliminarlos pide el código de administrador.
//
// Los errores devuelven 400/409 (nunca 401, que en la app cierra la
// sesión) con un `code` estable para mostrarlos en el idioma del equipo.

const OPEN_STATUSES = ["NEW", "ACCEPTED", "PREPARING", "READY"] as const;
const EPSILON = 0.01;
const cents = (n: number) => Math.round(n * 100) / 100;
const isOpen = (status: string) => (OPEN_STATUSES as readonly string[]).includes(status);

class EditError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}

const fail = (code: string, error: string, status = 400) => json({ error, code }, status);

function handleEdit(run: () => Promise<NextResponse>) {
  return withAuthErrors(async () => {
    try {
      return await run();
    } catch (err) {
      if (err instanceof EditError) return fail(err.code, err.message, err.status);
      throw err;
    }
  }, ORDER_PAYMENT_CORS);
}

function assertEditable(order: { paidAt: Date | null; status: string }) {
  if (order.paidAt) throw new EditError("PAID", "Este pedido ya está pagado.");
  if (!isOpen(order.status)) throw new EditError("CLOSED", "Este pedido ya no está abierto.");
}

const changed = () => new EditError("CHANGED", "El pedido cambió mientras lo editabas. Revísalo e intenta de nuevo.", 409);

const addSchema = z.object({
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
  // false: se entrega en el momento (ej. un refresco al retirar), sin
  // ticket en cocina o barra y sin sacar el pedido de «Listos».
  sendToKitchen: z.boolean().optional(),
});

/** POST /api/tenant/menu-orders/[id]/items — agrega productos a una cuenta abierta. */
export function handleAddItems(req: NextRequest, orderId: string) {
  return handleEdit(async () => {
    const parsed = addSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID", "Datos inválidos");

    const access = await requireOrderAccess(orderId);
    if (!access.ok) return access.response;
    assertEditable(access.order);

    const built = await buildOrderItems(access.session.tenantId, parsed.data.items);
    if (!built.ok) return fail("ITEM_UNAVAILABLE", built.error);

    const deliverNow = parsed.data.sendToKitchen === false;
    const now = new Date();

    const order = await db.$transaction(async (tx) => {
      const updated = await tx.menuOrder.updateMany({
        where: { id: orderId, paidAt: null, status: { in: [...OPEN_STATUSES] } },
        data: { subtotal: { increment: built.subtotal }, total: { increment: built.subtotal } },
      });
      if (updated.count === 0) throw changed();
      await tx.menuOrderItem.createMany({
        data: built.items.map((i) => ({ ...i, orderId, ...(deliverNow ? { stationId: null, printedAt: now } : {}) })),
      });
      // Lo que hay que preparar devuelve un pedido «Listo» a preparación:
      // ahí lo ve el tablero y lo toma la impresión. Se conserva readyAt
      // para no avisar dos veces al cliente que su pedido está listo.
      if (!deliverNow) {
        await tx.menuOrder.updateMany({ where: { id: orderId, status: "READY" }, data: { status: "PREPARING", preparingAt: now } });
      }
      return tx.menuOrder.findUnique({ where: { id: orderId }, include: { items: true, payments: true } });
    });

    return json({ order });
  });
}

const removeSchema = z.object({
  pin: z.string().regex(/^\d{4}$/),
  // Cuántas unidades quitar; sin indicarlo, la línea completa.
  quantity: z.number().int().min(1).max(50).optional(),
});

/** POST /api/tenant/menu-orders/[id]/items/[itemId]/remove — elimina un producto, con código de administrador. */
export function handleRemoveItem(req: NextRequest, orderId: string, itemId: string) {
  return handleEdit(async () => {
    const parsed = removeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID_PIN_FORMAT", "Código inválido");

    const access = await requireOrderAccess(orderId);
    if (!access.ok) return access.response;
    const { tenantId, userId } = access.session;

    const admin = await checkAdminPin(tenantId, userId, parsed.data.pin);
    if (!admin.ok) return fail(admin.code, admin.error, admin.status);

    const result = await db.$transaction(async (tx) => {
      // Un cobro desde otro equipo espera a que esto termine, y al revés.
      await lockOrder(tx, orderId);
      const order = await tx.menuOrder.findFirst({ where: { id: orderId, tenantId }, include: { items: true, payments: true } });
      if (!order) throw new EditError("NOT_FOUND", "Pedido no encontrado", 404);
      assertEditable(order);
      const item = order.items.find((i) => i.id === itemId);
      if (!item) throw new EditError("ITEM_NOT_FOUND", "Ese producto ya no está en el pedido.", 404);
      const quantity = parsed.data.quantity ?? item.quantity;
      if (quantity > item.quantity) throw changed();

      const paid = order.payments.reduce((sum, p) => sum + p.amount, 0);
      const emptiesOrder = order.items.length === 1 && quantity === item.quantity;
      const removed = cents(item.price * quantity);
      const subtotal = Math.max(0, cents(order.subtotal - removed));
      const total = cents(subtotal + order.deliveryFee);
      if (paid > 0 && emptiesOrder) {
        throw new EditError("HAS_PAYMENTS", "No se puede dejar sin productos un pedido que ya tiene cobros.");
      }
      if (total < paid - EPSILON) {
        throw new EditError("BELOW_PAID", "El total quedaría por debajo de lo que ya se cobró.");
      }

      // La estación recibe el aviso de «anulado» si el ticket salió o pudo
      // haber salido: la confirmación llega después de imprimir. Un pedido
      // sin aceptar todavía no se manda a imprimir.
      const mayBePrinted = Boolean(item.printedAt) || order.status !== "NEW";
      const hasPrinter = item.stationId ? (await tx.printer.count({ where: { tenantId, stationId: item.stationId } })) > 0 : false;
      await tx.orderItemVoid.create({
        data: {
          tenantId,
          orderId,
          name: item.name,
          price: item.price,
          quantity,
          addOns: item.addOns ?? undefined,
          notes: item.notes,
          stationId: item.stationId,
          approvedById: admin.adminId,
          requestedById: userId,
          printedAt: mayBePrinted && hasPrinter ? null : new Date(),
        },
      });

      // Quitar el último producto cancela la cuenta (igual que eliminar un
      // pedido): las líneas se conservan para el historial.
      const settled = !emptiesOrder && paid > 0 && total <= paid + EPSILON;
      // «Para llevar» saldado pero sin entregar sigue abierto, como al cobrarlo.
      const completes = settled && (order.fulfillment !== "TAKEOUT" || order.status === "READY");
      const updated = await tx.menuOrder.updateMany({
        // Si alguien más cobró o cambió la cuenta entretanto, no se toca.
        where: { id: orderId, paidAt: null, status: order.status, total: order.total },
        data: emptiesOrder
          ? { status: "CANCELLED" }
          : {
              subtotal,
              total,
              // Lo ya cobrado cubre el nuevo total: la cuenta queda saldada.
              ...(settled ? { paidAt: new Date(), receiptPrintPending: true } : {}),
              ...(completes ? { status: "COMPLETED" as const, completedAt: new Date() } : {}),
            },
      });
      if (updated.count === 0) throw changed();
      if (!emptiesOrder) {
        if (quantity === item.quantity) await tx.menuOrderItem.delete({ where: { id: item.id } });
        else await tx.menuOrderItem.update({ where: { id: item.id }, data: { quantity: item.quantity - quantity } });
      }

      return {
        cancelled: emptiesOrder,
        completed: completes,
        order: await tx.menuOrder.findUnique({ where: { id: orderId }, include: { items: true, payments: true } }),
      };
    });

    return json({ ok: true, ...result });
  });
}
