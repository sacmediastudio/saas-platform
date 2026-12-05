// Cómo sale el ticket de una estación:
//   KITCHEN: sin precios y con letra grande, para leerlo de lejos.
//   FULL:    con precios y datos del cliente, en tamaño normal (caja, bar).
export type TicketStyle = "KITCHEN" | "FULL";

const FULL_BY_NAME = /\b(caja|cajer[oa]|bar|barra|cashier|register|checkout)\b/i;

/** El tipo elegido en la estación; si no se eligió, se deduce del nombre. */
export function ticketStyleFor(station: { name: string; ticketStyle: string | null }): TicketStyle {
  if (station.ticketStyle === "KITCHEN" || station.ticketStyle === "FULL") return station.ticketStyle;
  return FULL_BY_NAME.test(station.name) ? "FULL" : "KITCHEN";
}
