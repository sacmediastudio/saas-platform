import { formatDate, money, orderTypeLabel, type EscposRaster, type ReceiptData, type StationTicketData } from "./receipt-render";

// Documento de impresión en bloques simples. El servidor decide QUÉ sale en el
// ticket y el recibo (y se puede cambiar sin tocar a los clientes); el Print
// Bridge de computadora solo lo convierte a ESC/POS: texto de la impresora, con
// su letra, y las imágenes (logo, QR) por `GS v 0`.
//
// Tamaños: 1 = normal, 2 = doble alto y ancho, 3 = triple.
export type PrintBlock =
  | { k: "text"; text: string; align?: "left" | "center" | "right"; size?: 1 | 2 | 3; bold?: boolean; invert?: boolean; indent?: number; hang?: number }
  | { k: "row"; left: string; right: string; size?: 1 | 2; bold?: boolean }
  | { k: "rule" }
  | { k: "blank" }
  | { k: "raster"; raster: EscposRaster }
  // QR: el programa usa el comando nativo de la impresora; `raster` es el plan B.
  | { k: "qr"; url: string; raster?: EscposRaster | null };

export type PrintDoc = PrintBlock[];

const text = (t: string, o: Omit<Extract<PrintBlock, { k: "text" }>, "k" | "text"> = {}): PrintBlock => ({ k: "text", text: t, ...o });
const row = (left: string, right: string, o: { size?: 1 | 2; bold?: boolean } = {}): PrintBlock => ({ k: "row", left, right, ...o });
const RULE: PrintBlock = { k: "rule" };
const BLANK: PrintBlock = { k: "blank" };

function whoLines(d: Pick<StationTicketData, "fulfillment" | "waiterName" | "customerName" | "customerPhone" | "deliveryAddress">): PrintBlock[] {
  const out: PrintBlock[] = [];
  if (d.fulfillment === "DINE_IN") {
    if (d.waiterName) out.push(text(`Mesero: ${d.waiterName}`, { bold: true }));
  } else {
    out.push(text(`Cliente: ${d.customerName}`, { bold: true }));
    if (d.customerPhone) out.push(text(d.customerPhone));
    if (d.fulfillment === "DELIVERY" && d.deliveryAddress) out.push(text(d.deliveryAddress));
  }
  return out;
}

// Cocina: sin precios ni datos de contacto, y todo grande.
function kitchenDoc(d: StationTicketData): PrintDoc {
  const who = d.fulfillment === "DINE_IN" ? (d.waiterName ? `Mesero: ${d.waiterName}` : null) : d.customerName;
  const doc: PrintDoc = [];
  if (d.voided) {
    doc.push(text("ANULADO", { align: "center", size: 3, bold: true, invert: true }));
    doc.push(text("No preparar", { align: "center", size: 2, bold: true, invert: true }));
    doc.push(BLANK);
  }
  doc.push(text(d.stationName.toUpperCase(), { align: "center", bold: true }));
  doc.push(text(orderTypeLabel(d), { align: "center", size: 2, bold: true }));
  if (who) doc.push(text(who, { align: "center", bold: true }));
  doc.push(row(`#${d.orderCode}`, formatDate(d.printedAt), { bold: true }));
  doc.push(RULE);
  for (const i of d.items) {
    const qty = `${i.quantity}x `;
    doc.push(text(`${qty}${i.name}`, { size: 2, bold: true, hang: qty.length }));
    for (const a of i.addOns) doc.push(text(`+ ${a}`, { bold: true, indent: 3 }));
    if (i.notes) doc.push(text(` ${i.notes} `, { bold: true, invert: true, indent: 3 }));
    doc.push(BLANK);
  }
  if (d.orderNotes) {
    doc.push(RULE);
    doc.push(text("Nota del pedido"));
    doc.push(text(` ${d.orderNotes} `, { bold: true, invert: true }));
  }
  return doc;
}

// Caja y bar: toda la información, con precios.
function fullDoc(d: StationTicketData): PrintDoc {
  const sym = d.currencySymbol;
  const total = d.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const doc: PrintDoc = [
    text(d.businessName, { align: "center", bold: true, size: 2 }),
    text(d.stationName.toUpperCase(), { align: "center", bold: true }),
    BLANK,
    text(orderTypeLabel(d), { align: "center", size: 2, bold: true }),
    BLANK,
    ...whoLines(d),
    RULE,
  ];
  for (const i of d.items) {
    doc.push(row(`${i.quantity}x ${i.name}`, money(sym, i.price * i.quantity), { bold: true }));
    for (const a of i.addOns) doc.push(text(`+ ${a}`, { indent: 2 }));
    if (i.notes) doc.push(text(`"${i.notes}"`, { indent: 2 }));
  }
  if (d.orderNotes) {
    doc.push(BLANK);
    doc.push(text(`Nota del pedido: ${d.orderNotes}`));
  }
  doc.push(RULE);
  // Suma solo lo que va en este ticket: cada estación recibe sus productos.
  doc.push(row("Total de este ticket", money(sym, total), { bold: true }));
  doc.push(row(formatDate(d.printedAt), `#${d.orderCode}`));
  return doc;
}

export function stationTicketDoc(d: StationTicketData): PrintDoc {
  // El aviso de anulado sale siempre grande y sin precios.
  return d.style === "FULL" && !d.voided ? fullDoc(d) : kitchenDoc(d);
}

export interface ReceiptDocAssets {
  logo?: EscposRaster | null;
  qr?: EscposRaster | null;
}

// Recibo del cliente: mismo contenido que el recibo dibujado.
export function receiptDoc(d: ReceiptData, assets: ReceiptDocAssets = {}): PrintDoc {
  const sym = d.currencySymbol;
  const doc: PrintDoc = [];
  if (assets.logo) {
    doc.push({ k: "raster", raster: assets.logo });
    doc.push(BLANK);
  }
  doc.push(text(d.businessName, { align: "center", size: 2, bold: true }));
  if (d.address) doc.push(text(d.address, { align: "center" }));
  doc.push(BLANK);
  doc.push(text(orderTypeLabel(d), { align: "center", size: 2, bold: true }));
  doc.push(BLANK);
  doc.push(...whoLines(d));
  doc.push(RULE);

  for (const i of d.items) {
    doc.push(row(`${i.quantity}x ${i.name}`, money(sym, i.price * i.quantity), { bold: true }));
    for (const a of i.addOns) doc.push(text(`+ ${a}`, { indent: 2 }));
    if (i.notes) doc.push(text(`"${i.notes}"`, { indent: 2 }));
  }
  doc.push(RULE);

  // La propina va aparte del total de la venta.
  const tip = Math.round(d.payments.reduce((sum, p) => sum + (p.tipAmount ?? 0) * 100, 0)) / 100;
  doc.push(row("Total", money(sym, d.total), { bold: true, size: 2 }));
  if (tip > 0) {
    doc.push(row("Propina", money(sym, tip)));
    doc.push(row("Total cobrado", money(sym, d.total + tip), { bold: true }));
  }
  if (d.secondary) doc.push(text(money(d.secondary.symbol, (d.total + tip) * d.secondary.rate), { align: "right" }));
  doc.push(BLANK);
  for (const p of d.payments) {
    const due = p.amount + (p.tipAmount ?? 0);
    if (p.method !== "CASH") {
      doc.push(row(p.method === "CARD" ? "Tarjeta" : "Transferencia", money(sym, due)));
    } else {
      doc.push(row("Efectivo", money(sym, p.tendered ?? due)));
      if (p.tendered && p.tendered > due + 0.005) doc.push(row("Cambio", money(sym, p.tendered - due)));
    }
  }

  const refunds = d.refunds ?? [];
  if (refunds.length) {
    doc.push(RULE);
    for (const r of refunds) {
      const how = r.method === "CASH" ? "efectivo" : r.method === "CARD" ? "tarjeta" : "transferencia";
      doc.push(row(`Reembolso (${how})`, `-${money(sym, r.amount)}`));
    }
    const net = d.total - refunds.reduce((sum, r) => sum + r.amount, 0);
    doc.push(row("Total neto", money(sym, net), { bold: true }));
  }

  doc.push(RULE);
  doc.push(text(d.businessName, { align: "center", bold: true }));
  if (d.address || d.phone) doc.push(text([d.address, d.phone].filter(Boolean).join(" - "), { align: "center" }));
  doc.push(BLANK);
  doc.push(row(formatDate(d.printedAt), `#${d.orderCode}`));

  if (d.loyaltyQr) {
    doc.push(RULE);
    doc.push(text("Escanea y suma tu sello", { align: "center", bold: true, size: 2 }));
    doc.push({ k: "qr", url: d.loyaltyQr.url, raster: assets.qr ?? null });
    doc.push(text(`Un solo uso - hasta el ${formatDate(d.loyaltyQr.expiresAt)}`, { align: "center", bold: true }));
  }
  return doc;
}
