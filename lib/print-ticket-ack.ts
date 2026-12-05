// La app de iPad imprime los tickets dibujados por la misma vía que los
// recibos y confirma cada uno devolviendo su `orderId`. Para saber qué
// líneas salieron, ese identificador las lleva escritas:
//   ticket:<línea>.<línea>:<pedido>
// Termina en el id del pedido porque la app muestra sus últimos 5
// caracteres como número de pedido en el registro de impresión.
const PREFIX = "ticket:";

export function encodeTicketAck(orderId: string, itemIds: string[]): string {
  return `${PREFIX}${itemIds.join(".")}:${orderId}`;
}

/** Separa las confirmaciones de tickets (líneas impresas) de las de recibos. */
export function splitPrintAcks(ids: string[]): { itemIds: string[]; receiptOrderIds: string[] } {
  const itemIds: string[] = [];
  const receiptOrderIds: string[] = [];
  for (const id of ids) {
    if (id.startsWith(PREFIX)) itemIds.push(...id.slice(PREFIX.length).split(":")[0].split(".").filter(Boolean));
    else receiptOrderIds.push(id);
  }
  return { itemIds, receiptOrderIds };
}
