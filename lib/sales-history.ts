import { db } from "./db";
import { getDateLabelInTz, getDayBoundsInTz } from "./timezone";
import { cents, sumAmounts, sumTips, summarizeSales } from "./sales-summary";
import { placeName } from "./order-place";

// Historial de ventas del panel: totales de un rango de fechas, por día y, cuando
// se mira un solo día, cada venta con sus productos.

export const MAX_HISTORY_DAYS = 366;
const DAY_MS = 24 * 60 * 60_000;

const toUtc = (label: string) => Date.parse(`${label}T00:00:00Z`);
export const shiftDay = (label: string, days: number) => new Date(toUtc(label) + days * DAY_MS).toISOString().slice(0, 10);
const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(toUtc(value)) && shiftDay(value, 0) === value;

/** Fechas pedidas en la URL, corregidas: sin futuro, en orden y de un año como máximo. */
export function historyRange(from: unknown, to: unknown, today: string) {
  let end = isDay(to) && to < today ? to : today;
  let start = isDay(from) ? from : shiftDay(end, -6);
  if (start > today) start = today;
  if (start > end) [start, end] = [end, start];
  const oldest = shiftDay(end, -(MAX_HISTORY_DAYS - 1));
  return { from: start < oldest ? oldest : start, to: end };
}

export async function loadSalesHistory(tenantId: string, from: string, to: string, timeZone: string) {
  const orders = await db.menuOrder.findMany({
    where: {
      tenantId,
      paidAt: { gte: getDayBoundsInTz(from, timeZone).start, lte: getDayBoundsInTz(to, timeZone).end },
    },
    select: {
      id: true,
      paidAt: true,
      fulfillment: true,
      customerName: true,
      total: true,
      table: { select: { name: true } },
      waiter: { select: { name: true } },
      payments: { select: { method: true, amount: true, tipAmount: true } },
      refunds: { select: { method: true, amount: true } },
    },
    orderBy: { paidAt: "desc" },
  });

  const byDay = new Map<string, typeof orders>();
  for (const order of orders) {
    const date = getDateLabelInTz(order.paidAt!, timeZone);
    const list = byDay.get(date);
    if (list) list.push(order);
    else byDay.set(date, [order]);
  }

  // Los productos solo se traen al mirar un día: en un rango largo no se muestran.
  const items =
    from === to && orders.length > 0
      ? await db.menuOrderItem.findMany({
          where: { orderId: { in: orders.map((o) => o.id) } },
          select: { id: true, orderId: true, name: true, price: true, quantity: true },
          orderBy: { id: "asc" },
        })
      : [];

  // Propinas por mesero (la propina es del mesero que tomó el pedido). Sin mesero
  // (pickup, delivery) quedan aparte, con waiter null.
  const tipsByWaiter = new Map<string, number>();
  for (const order of orders) {
    const tip = sumTips(order.payments);
    if (tip <= 0) continue;
    const key = order.waiter?.name ?? "";
    tipsByWaiter.set(key, cents((tipsByWaiter.get(key) ?? 0) + tip));
  }

  return {
    summary: summarizeSales(orders),
    tipsByWaiter: Array.from(tipsByWaiter, ([name, tips]) => ({ name: name || null, tips })).sort((a, b) => b.tips - a.tips),
    days: Array.from(byDay, ([date, list]) => ({ date, ...summarizeSales(list) })),
    sales:
      from === to
        ? orders.map((o) => ({
            id: o.id,
            paidAt: o.paidAt!.toISOString(),
            fulfillment: o.fulfillment,
            customerName: o.customerName,
            tableName: placeName(o),
            waiterName: o.waiter?.name ?? null,
            total: cents(o.total),
            refunded: sumAmounts(o.refunds),
            tips: sumTips(o.payments),
            methods: Array.from(new Set(o.payments.map((p) => p.method))),
            items: items.filter((i) => i.orderId === o.id).map(({ id, name, price, quantity }) => ({ id, name, price, quantity })),
          }))
        : [],
  };
}

export type SalesHistory = Awaited<ReturnType<typeof loadSalesHistory>>;
