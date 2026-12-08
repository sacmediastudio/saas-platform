// El «lugar» de un pedido en local para tickets, recibos y Ventas: la mesa o,
// en una cuenta sin mesa, el nombre con el que quedó abierta.
export function placeName(order: { table: { name: string } | null; fulfillment: string; customerName: string }): string | null {
  return order.table?.name ?? (order.fulfillment === "DINE_IN" ? order.customerName || null : null);
}
