// Totales de ventas. Lo usan la pestaña Ventas de la app y el historial del
// panel, para que los dos muestren siempre los mismos números.

type Movement = { method: "CASH" | "CARD" | "TRANSFER"; amount: number };

export const cents = (n: number) => Math.round(n * 100) / 100;
export const sumAmounts = (rows: { amount: number }[]) => cents(rows.reduce((total, r) => total + r.amount, 0));

/** Un reembolso se descuenta de la venta a la que pertenece, no del día en que se hizo. */
export function summarizeSales(orders: { payments: Movement[]; refunds: Movement[] }[]) {
  const payments = orders.flatMap((o) => o.payments);
  const refunds = orders.flatMap((o) => o.refunds);
  // Cada medio de pago ya viene con los reembolsos descontados.
  const byMethod = (method: Movement["method"]) =>
    cents(sumAmounts(payments.filter((p) => p.method === method)) - sumAmounts(refunds.filter((r) => r.method === method)));
  const gross = sumAmounts(payments);
  const refunded = sumAmounts(refunds);
  return { count: orders.length, gross, refunded, net: cents(gross - refunded), cash: byMethod("CASH"), card: byMethod("CARD"), transfer: byMethod("TRANSFER") };
}

export type SalesSummary = ReturnType<typeof summarizeSales>;
