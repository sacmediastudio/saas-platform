import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "./db";
import { requirePermission } from "./auth";
import { requireModuleEnabled } from "./modules";
import { withAuthErrors } from "./api-route";
import { buildOrderItems } from "./order-builder";
import { userName } from "./order-opener";
import { ORDER_PAYMENT_CORS, lockOrder, orderJson as json, requireOrderAccess } from "./order-payments";

// Cuentas abiertas: por cobrar más tarde, aunque sea otro turno u otro día.
// Salen de la columna «Listos», dejan libre la mesa y se pueden fusionar.
// Errores con 400/409 (nunca 401, que en la app cierra la sesión) y un
// `code` estable.

// Un pedido en línea sin aceptar todavía no es una cuenta.
const PARKABLE: string[] = ["ACCEPTED", "PREPARING", "READY"];
const cents = (n: number) => Math.round(n * 100) / 100;
const fail = (code: string, error: string, status = 400) => json({ error, code }, status);
const isOpenAccount = (o: { paidAt: Date | null; status: string }) => !o.paidAt && PARKABLE.includes(o.status);

const name = z.string().trim().min(1).max(60);

/** POST /api/tenant/menu-orders/[id]/park — pasa un pedido sin cobrar a «Cuentas abiertas». */
export function handlePark(req: NextRequest, orderId: string) {
  return withAuthErrors(async () => {
    const parsed = z.object({ name }).safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID", "Escribe a nombre de quién queda.");

    // Se envía desde el tablero: vale también el permiso de Pedidos.
    const access = await requireOrderAccess(orderId, { salesToo: true });
    if (!access.ok) return access.response;

    const order = await db.$transaction(async (tx) => {
      // Con la fila bloqueada: no se puede cobrar o eliminar a la vez.
      await lockOrder(tx, orderId);
      const current = await tx.menuOrder.findUniqueOrThrow({ where: { id: orderId } });
      if (!isOpenAccount(current)) return null;
      const openedByName =
        current.openedByName ?? (current.waiterId ? await userName(current.tenantId, current.waiterId, tx) : null);
      return tx.menuOrder.update({
        where: { id: orderId },
        data: { customerName: parsed.data.name, parkedAt: current.parkedAt ?? new Date(), tableId: null, openedByName },
      });
    });

    if (!order) return fail("NOT_OPEN", "Esta cuenta ya no está abierta.", 409);
    return json({ order });
  }, ORDER_PAYMENT_CORS);
}

const createSchema = z.object({
  customerName: name,
  // Quién la abrió, si hay un mesero fichado en la tablet.
  waiterId: z.string().min(1).optional(),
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

/** POST /api/tenant/open-accounts — cuenta «Personalizado»: en el local, sin mesa y con nombre. */
export function handleCreateAccount(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await requirePermission("WAITER");
    await requireModuleEnabled(session.tenantId, "ORDERS");

    const parsed = createSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID", "Datos inválidos");
    const data = parsed.data;

    const waiter = data.waiterId
      ? await db.user.findFirst({ where: { id: data.waiterId, tenantId: session.tenantId }, select: { id: true } })
      : null;

    const built = await buildOrderItems(session.tenantId, data.items);
    if (!built.ok) return fail("ITEM_UNAVAILABLE", built.error);

    const now = new Date();
    const order = await db.menuOrder.create({
      data: {
        tenantId: session.tenantId,
        waiterId: waiter?.id ?? null,
        openedByName: await userName(session.tenantId, waiter?.id ?? session.userId),
        fulfillment: "DINE_IN",
        customerName: data.customerName,
        customerEmail: "",
        customerPhone: "",
        status: "PREPARING",
        acceptedAt: now,
        preparingAt: now,
        parkedAt: now,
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

const mergeSchema = z.object({
  targetId: z.string().min(1),
  sourceIds: z.array(z.string().min(1)).min(1).max(20),
});

/**
 * POST /api/tenant/open-accounts/merge — junta varias cuentas en una. Los
 * productos y los cobros parciales pasan a la cuenta elegida; las otras quedan
 * canceladas en cero, marcadas con `mergedIntoId`. No se borra nada.
 */
export function handleMergeAccounts(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await requirePermission("ORDERS");
    await requireModuleEnabled(session.tenantId, "ORDERS");

    const parsed = mergeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID", "Datos inválidos");
    const { targetId } = parsed.data;
    const sourceIds = [...new Set(parsed.data.sourceIds)].filter((id) => id !== targetId);
    if (sourceIds.length === 0) return fail("INVALID", "Elige al menos dos cuentas.");

    const order = await db.$transaction(async (tx) => {
      const ids = [targetId, ...sourceIds].sort();
      // Siempre en el mismo orden: dos fusiones a la vez no se bloquean entre sí.
      for (const id of ids) await lockOrder(tx, id);
      const accounts = await tx.menuOrder.findMany({ where: { id: { in: ids }, tenantId: session.tenantId } });
      if (accounts.length !== ids.length || !accounts.every((a) => a.parkedAt && isOpenAccount(a))) return null;

      const target = accounts.find((a) => a.id === targetId)!;
      const sources = accounts.filter((a) => a.id !== targetId);
      const sum = (pick: (a: (typeof accounts)[number]) => number) => cents(accounts.reduce((s, a) => s + pick(a), 0));
      // Si alguna todavía se está preparando, la cuenta unida también.
      const cooking = accounts.some((a) => a.status !== "READY");
      const notes = [target, ...sources].map((a) => a.notes).filter(Boolean).join(" / ");

      await tx.menuOrderItem.updateMany({ where: { orderId: { in: sourceIds } }, data: { orderId: targetId } });
      await tx.orderPayment.updateMany({ where: { orderId: { in: sourceIds } }, data: { orderId: targetId } });
      await tx.menuOrder.updateMany({
        where: { id: { in: sourceIds } },
        data: { status: "CANCELLED", mergedIntoId: targetId, subtotal: 0, deliveryFee: 0, total: 0 },
      });
      return tx.menuOrder.update({
        where: { id: targetId },
        data: {
          subtotal: sum((a) => a.subtotal),
          deliveryFee: sum((a) => a.deliveryFee),
          total: sum((a) => a.total),
          notes: notes || null,
          ...(cooking && target.status === "READY" ? { status: "PREPARING", preparingAt: new Date() } : {}),
        },
        include: { items: true, payments: true },
      });
    });

    if (!order) return fail("CHANGED", "Alguna de las cuentas cambió. Revisa la lista e intenta de nuevo.", 409);
    return json({ order });
  }, ORDER_PAYMENT_CORS);
}
