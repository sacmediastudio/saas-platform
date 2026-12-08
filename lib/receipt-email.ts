import type { ReceiptData } from "./receipt-render";

// Versión en HTML del recibo del cliente, para enviarla por correo.

type Language = "es" | "en";

const WORDS = {
  es: {
    subject: (business: string, code: string) => `Tu recibo de ${business} (#${code})`,
    receipt: "Recibo",
    table: "Mesa",
    takeout: "Para llevar",
    waiter: "Mesero",
    total: "Total",
    cash: "Efectivo",
    card: "Tarjeta",
    transfer: "Transferencia",
    change: "Cambio",
    refundCash: "Reembolso (efectivo)",
    refundCard: "Reembolso (tarjeta)",
    refundTransfer: "Reembolso (transferencia)",
    net: "Total neto",
    thanks: "¡Gracias por tu compra!",
  },
  en: {
    subject: (business: string, code: string) => `Your receipt from ${business} (#${code})`,
    receipt: "Receipt",
    table: "Table",
    takeout: "Takeout",
    waiter: "Waiter",
    total: "Total",
    cash: "Cash",
    card: "Card",
    transfer: "Transfer",
    change: "Change",
    refundCash: "Refund (cash)",
    refundCard: "Refund (card)",
    refundTransfer: "Refund (transfer)",
    net: "Net total",
    thanks: "Thank you for your purchase!",
  },
};

// Nombres de productos, notas y datos del negocio los escribe una
// persona: nunca van al HTML sin escapar.
const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function buildReceiptEmail(d: ReceiptData, language: Language, timeZone: string): { subject: string; html: string } {
  const w = WORDS[language];
  const money = (n: number) => `${escapeHtml(d.currencySymbol)}${n.toFixed(2)}`;
  const line = (left: string, right: string, style = "") =>
    `<tr><td style="padding:3px 0;${style}">${left}</td><td style="padding:3px 0 3px 12px; text-align:right; white-space:nowrap; vertical-align:top;${style}">${right}</td></tr>`;
  const small = (value: string) => `<div style="font-size:12px; color:#777; padding-left:8px;">${value}</div>`;

  const where =
    d.fulfillment === "DINE_IN"
      ? [d.tableName ? (/^\d+$/.test(d.tableName) ? `${w.table} ${d.tableName}` : d.tableName) : w.table, d.waiterName ? `${w.waiter}: ${d.waiterName}` : null]
      : [d.fulfillment === "TAKEOUT" ? w.takeout : d.fulfillment === "DELIVERY" ? "Delivery" : "Pickup", d.customerName];

  const items = d.items
    .map((i) =>
      line(
        `${i.quantity}× ${escapeHtml(i.name)}${i.addOns.map((a) => small(`+ ${escapeHtml(a)}`)).join("")}${i.notes ? small(escapeHtml(i.notes)) : ""}`,
        money(i.price * i.quantity)
      )
    )
    .join("");

  const payments = d.payments
    .map((p) => {
      if (p.method !== "CASH") return line(p.method === "CARD" ? w.card : w.transfer, money(p.amount));
      const change = p.tendered && p.tendered > p.amount + 0.005 ? line(w.change, money(p.tendered - p.amount)) : "";
      return line(w.cash, money(p.tendered ?? p.amount)) + change;
    })
    .join("");

  const refunds = d.refunds ?? [];
  const refundRows = refunds.length
    ? refunds.map((r) => line(r.method === "CASH" ? w.refundCash : r.method === "CARD" ? w.refundCard : w.refundTransfer, `-${money(r.amount)}`, "color:#b91c1c;")).join("") +
      line(w.net, money(d.total - refunds.reduce((sum, r) => sum + r.amount, 0)), "font-weight:700;")
    : "";

  const date = new Intl.DateTimeFormat(language, { timeZone, dateStyle: "medium", timeStyle: "short" }).format(d.printedAt);
  const table = (rows: string) =>
    `<table style="width:100%; border-collapse:collapse; font-size:14px; color:#222; border-top:1px solid #e5e5e5; margin-top:12px; padding-top:8px;">${rows}</table>`;

  const html = `
    <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto; padding: 24px;">
      <h1 style="font-size:20px; text-align:center; margin:0 0 4px; color:#002D09;">${escapeHtml(d.businessName)}</h1>
      ${d.address || d.phone ? `<p style="font-size:12px; text-align:center; color:#777; margin:0;">${escapeHtml([d.address, d.phone].filter(Boolean).join(" · "))}</p>` : ""}
      <p style="font-size:13px; text-align:center; color:#444; margin:16px 0 0;">${w.receipt} #${escapeHtml(d.orderCode)} · ${escapeHtml(date)}</p>
      <p style="font-size:13px; text-align:center; color:#444; margin:4px 0 0;">${escapeHtml(where.filter(Boolean).join(" · "))}</p>
      ${table(items)}
      ${table(line(w.total, money(d.total), "font-weight:700; font-size:16px;") + payments)}
      ${refundRows ? table(refundRows) : ""}
      <p style="font-size:13px; text-align:center; color:#777; margin-top:20px;">${w.thanks}</p>
    </div>
  `;
  return { subject: w.subject(d.businessName, d.orderCode), html };
}
