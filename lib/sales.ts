import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { requirePermission } from "./auth";
import { requireModuleEnabled } from "./modules";
import { withAuthErrors } from "./api-route";
import { checkAdminPin } from "./admin-pin";
import { rateLimit } from "./rate-limit";
import { getDateLabelInTz, getDayBoundsInTz } from "./timezone";
import { loadReceiptData } from "./receipt-render";
import { buildReceiptEmail } from "./receipt-email";
import { sendReceiptEmail } from "./email";
import { ORDER_PAYMENT_CORS, orderJson as json } from "./order-payments";

// Ventas del día en Zertoo Orders: listado de recibos, reembolsos y envío
// del recibo por correo. Todo exige el permiso de Pedidos.
//
// Los errores devuelven 400/409 (nunca 401, que en la app cierra la
// sesión) con un `code` estable para mostrarlos en el idioma del equipo.

const cents = (n: number) => Math.round(n * 100) / 100;
const sum = (rows: { amount: number }[]) => cents(rows.reduce((total, r) => total + r.amount, 0));
const fail = (code: string, error: string, status = 400, extra: Record<string, unknown> = {}) =>
  json({ error, code, ...extra }, status);

async function requireSalesAccess() {
  const session = await requirePermission("ORDERS");
  await requireModuleEnabled(session.tenantId, "ORDERS");
  return session;
}

const saleInclude = {
  items: { orderBy: { id: "asc" } },
  payments: { orderBy: { createdAt: "asc" } },
  refunds: { orderBy: { createdAt: "asc" } },
  table: { select: { name: true } },
  waiter: { select: { name: true } },
} satisfies Prisma.MenuOrderInclude;

type SaleRow = Prisma.MenuOrderGetPayload<{ include: typeof saleInclude }>;

function toSale(o: SaleRow) {
  const paid = sum(o.payments);
  const refunded = sum(o.refunds);
  return {
    id: o.id,
    paidAt: o.paidAt,
    fulfillment: o.fulfillment,
    status: o.status,
    customerName: o.customerName,
    customerEmail: o.customerEmail,
    tableName: o.table?.name ?? null,
    waiterName: o.waiter?.name ?? null,
    subtotal: o.subtotal,
    deliveryFee: o.deliveryFee,
    total: o.total,
    paid,
    refunded,
    refundable: cents(Math.max(0, paid - refunded)),
    items: o.items.map((i) => ({ id: i.id, name: i.name, price: i.price, quantity: i.quantity, addOns: i.addOns, notes: i.notes })),
    payments: o.payments.map((p) => ({ id: p.id, method: p.method, amount: p.amount })),
    refunds: o.refunds.map((r) => ({ id: r.id, method: r.method, amount: r.amount, reason: r.reason, createdAt: r.createdAt })),
  };
}

/** GET /api/tenant/sales — ventas cobradas hoy, en la zona horaria del negocio. */
export function handleSalesToday() {
  return withAuthErrors(async () => {
    const session = await requireSalesAccess();
    const tenant = await db.tenant.findUniqueOrThrow({ where: { id: session.tenantId }, select: { timezone: true } });
    const date = getDateLabelInTz(new Date(), tenant.timezone);
    const { start, end } = getDayBoundsInTz(date, tenant.timezone);

    const orders = await db.menuOrder.findMany({
      where: { tenantId: session.tenantId, paidAt: { gte: start, lte: end } },
      include: saleInclude,
      orderBy: { paidAt: "desc" },
    });
    const sales = orders.map(toSale);

    const payments = orders.flatMap((o) => o.payments);
    const refunds = orders.flatMap((o) => o.refunds);
    const byMethod = (method: "CASH" | "CARD") =>
      cents(sum(payments.filter((p) => p.method === method)) - sum(refunds.filter((r) => r.method === method)));
    const gross = sum(payments);
    const refunded = sum(refunds);

    return json({
      date,
      timeZone: tenant.timezone,
      // Efectivo y tarjeta ya vienen con los reembolsos descontados.
      summary: { count: sales.length, gross, refunded, net: cents(gross - refunded), cash: byMethod("CASH"), card: byMethod("CARD") },
      sales,
    });
  }, ORDER_PAYMENT_CORS);
}

/** Cancela un pedido sin entregar y avisa a las estaciones que recibieron, o pueden estar recibiendo, su ticket. */
async function cancelUnservedOrder(tx: Prisma.TransactionClient, order: SaleRow, adminId: string, userId: string) {
  const { tenantId } = order;
  const printers = await tx.printer.findMany({ where: { tenantId }, select: { stationId: true } });
  const withPrinter = new Set(printers.map((p) => p.stationId));
  // Sin mirar printedAt: la confirmación llega después de imprimir.
  const sent = order.items.filter((i) => i.stationId && withPrinter.has(i.stationId));
  if (sent.length > 0) {
    await tx.orderItemVoid.createMany({
      data: sent.map((i) => ({
        tenantId,
        orderId: order.id,
        name: i.name,
        price: i.price,
        quantity: i.quantity,
        addOns: i.addOns ?? undefined,
        notes: i.notes,
        stationId: i.stationId,
        approvedById: adminId,
        requestedById: userId,
      })),
    });
  }
  await tx.menuOrder.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
}

const refundSchema = z.object({
  pin: z.string(),
  amount: z.number().positive().max(1_000_000),
  method: z.enum(["CASH", "CARD"]),
  reason: z.string().trim().max(200).optional(),
});

/** POST .../refund — registra un reembolso total o parcial. Pide el código de administrador. */
export function handleRefund(req: NextRequest, orderId: string) {
  return withAuthErrors(async () => {
    const session = await requireSalesAccess();

    const parsed = refundSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID", "Datos inválidos");
    if (!/^\d{4}$/.test(parsed.data.pin)) return fail("INVALID_PIN_FORMAT", "Código inválido");
    const amount = cents(parsed.data.amount);
    if (amount <= 0) return fail("INVALID", "Datos inválidos");

    const admin = await checkAdminPin(session.tenantId, session.userId, parsed.data.pin);
    if (!admin.ok) return fail(admin.code, admin.error, admin.status);

    try {
      // Serializable: dos reembolsos a la vez no pueden devolver, entre
      // los dos, más de lo cobrado.
      const result = await db.$transaction(
        async (tx) => {
          const order = await tx.menuOrder.findFirst({ where: { id: orderId, tenantId: session.tenantId }, include: saleInclude });
          if (!order) return { error: fail("NOT_FOUND", "Pedido no encontrado", 404) };
          if (!order.paidAt) return { error: fail("NOT_PAID", "Este pedido no está pagado.") };
          const refundable = cents(sum(order.payments) - sum(order.refunds));
          if (amount > refundable) {
            return { error: fail("EXCEEDS_REFUNDABLE", "El monto supera lo que queda por reembolsar.", 400, { refundable }) };
          }
          // «Para llevar» cobrado y sin entregar, devuelto por completo: el
          // pedido se cancela y la cocina recibe el aviso de anulado.
          const cancels =
            order.fulfillment === "TAKEOUT" && (order.status === "PREPARING" || order.status === "READY") && amount >= refundable;
          if (cancels) await cancelUnservedOrder(tx, order, admin.adminId, session.userId);
          await tx.orderRefund.create({
            data: {
              tenantId: session.tenantId,
              orderId: order.id,
              amount,
              method: parsed.data.method,
              reason: parsed.data.reason || null,
              approvedById: admin.adminId,
              requestedById: session.userId,
            },
          });
          return { order: await tx.menuOrder.findUniqueOrThrow({ where: { id: order.id }, include: saleInclude }) };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );
      if (result.error) return result.error;
      return json({ sale: toSale(result.order) });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        return fail("CHANGED", "La venta cambió mientras la editabas. Revísala e intenta de nuevo.", 409);
      }
      throw err;
    }
  }, ORDER_PAYMENT_CORS);
}

const emailSchema = z.object({
  email: z.string().trim().email().max(200),
  language: z.enum(["es", "en"]).optional(),
});

/** POST .../receipt-email — envía el recibo de un pedido pagado a un correo. */
export function handleReceiptEmail(req: NextRequest, orderId: string) {
  return withAuthErrors(async () => {
    const session = await requireSalesAccess();

    const parsed = emailSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID_EMAIL", "Correo inválido");

    const order = await db.menuOrder.findFirst({
      where: { id: orderId, tenantId: session.tenantId },
      select: { paidAt: true, tenant: { select: { timezone: true, contactEmail: true } } },
    });
    if (!order) return fail("NOT_FOUND", "Pedido no encontrado", 404);
    if (!order.paidAt) return fail("NOT_PAID", "Este pedido no está pagado.");

    // Tope por negocio: la app no debe servir para enviar correos en masa.
    const limit = rateLimit(`receipt-email:${session.tenantId}`, 60, 60 * 60_000);
    if (!limit.allowed) return fail("RATE_LIMITED", "Demasiados envíos. Espera unos minutos.", 429);

    const data = await loadReceiptData(orderId, session.tenantId);
    if (!data) return fail("NOT_FOUND", "Pedido no encontrado", 404);
    const { subject, html } = buildReceiptEmail(data, parsed.data.language ?? "es", order.tenant.timezone);

    const outcome = await sendReceiptEmail({
      to: parsed.data.email,
      subject,
      html,
      replyTo: order.tenant.contactEmail,
      logFallback: `Recibo #${data.orderCode} para ${parsed.data.email}`,
    });
    if (outcome === "not_configured") return fail("EMAIL_NOT_CONFIGURED", "El envío de correos no está configurado.", 503);
    if (outcome === "failed") return fail("EMAIL_FAILED", "No se pudo enviar el correo.", 502);
    return json({ ok: true });
  }, ORDER_PAYMENT_CORS);
}
