import { readFile } from "fs/promises";
import path from "path";
import satori from "satori";
import QRCode from "qrcode";
import sharp from "sharp";
import { db } from "./db";
import type { TicketStyle } from "./ticket-style";
import { placeName } from "./order-place";

// Recibo del cliente (plantilla "recibo printer.pdf"): se arma como imagen
// en el servidor y el Print Bridge solo manda los bytes a la impresora —
// así el diseño respeta la plantilla, las tildes/ñ salen bien (ESC/POS en
// ASCII las rompe) y cambiar el diseño no requiere un build nuevo de la app.

// Papel de 80 mm a 203 dpi: 576 puntos útiles. Si la impresora real fuera de
// otro ancho, es la única constante a ajustar.
export const RECEIPT_WIDTH = 576;
const BYTES_PER_ROW = RECEIPT_WIDTH / 8;
const RECEIPT_TIMEZONE = process.env.RECEIPT_TIMEZONE || "America/Aruba";

// Los mismos símbolos que muestran el menú y la app de Orders.
export const CURRENCY_SYMBOL: Record<string, string> = {
  USD: "$",
  AWG: "Afl. ",
  EUR: "€",
  MXN: "$",
  COP: "$",
  ARS: "$",
  CLP: "$",
  PEN: "S/ ",
  BRL: "R$ ",
};

export interface ReceiptData {
  businessName: string;
  address: string | null;
  phone: string | null;
  logoUrl: string | null;
  currencySymbol: string;
  // Moneda secundaria del negocio: el total también sale en ella, debajo.
  // `rate` son unidades de la secundaria por 1 de la principal.
  secondary?: { symbol: string; rate: number } | null;
  orderCode: string;
  fulfillment: "PICKUP" | "DELIVERY" | "DINE_IN" | "TAKEOUT";
  tableName: string | null;
  waiterName: string | null;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string | null;
  items: { name: string; quantity: number; price: number; addOns: string[]; notes: string | null }[];
  total: number;
  payments: { method: "CASH" | "CARD" | "TRANSFER"; amount: number; tendered: number | null; tipAmount?: number }[];
  refunds?: { method: "CASH" | "CARD" | "TRANSFER"; amount: number }[];
  printedAt: Date;
  // Solo en el recibo impreso: QR para sumar el sello (ver lib/loyalty-claim.ts).
  loyaltyQr?: { url: string; expiresAt: Date } | null;
}

export async function loadReceiptData(orderId: string, tenantId: string): Promise<ReceiptData | null> {
  const order = await db.menuOrder.findFirst({
    where: { id: orderId, tenantId },
    include: {
      items: { orderBy: { id: "asc" } },
      payments: { orderBy: { createdAt: "asc" } },
      refunds: { orderBy: { createdAt: "asc" } },
      waiter: { select: { name: true } },
      table: { select: { name: true } },
      tenant: {
        select: {
          name: true,
          address: true,
          contactPhone: true,
          logoUrl: true,
          currency: true,
          secondaryCurrencyCode: true,
          secondaryCurrencyRate: true,
        },
      },
    },
  });
  if (!order) return null;

  // Igual que en la caja: la segunda moneda solo cuenta si tiene tasa.
  const t = order.tenant;
  const hasSecond =
    !!t.secondaryCurrencyCode && !!t.secondaryCurrencyRate && t.secondaryCurrencyRate > 0 && t.secondaryCurrencyCode !== t.currency;

  return {
    businessName: order.tenant.name,
    address: order.tenant.address,
    phone: order.tenant.contactPhone,
    logoUrl: order.tenant.logoUrl,
    currencySymbol: CURRENCY_SYMBOL[order.tenant.currency] ?? `${order.tenant.currency} `,
    secondary: hasSecond
      ? {
          symbol: CURRENCY_SYMBOL[t.secondaryCurrencyCode!] ?? `${t.secondaryCurrencyCode} `,
          rate: t.secondaryCurrencyRate!,
        }
      : null,
    orderCode: order.id.slice(-5).toUpperCase(),
    fulfillment: order.fulfillment,
    tableName: placeName(order),
    waiterName: order.waiter?.name ?? null,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    deliveryAddress: order.deliveryAddress,
    items: order.items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      price: i.price,
      addOns: Array.isArray(i.addOns) ? (i.addOns as { name: string }[]).map((a) => a.name) : [],
      notes: i.notes,
    })),
    total: order.total,
    payments: order.payments.map((p) => ({ method: p.method, amount: p.amount, tendered: p.tendered, tipAmount: p.tipAmount })),
    refunds: order.refunds.map((r) => ({ method: r.method, amount: r.amount })),
    printedAt: order.paidAt ?? new Date(),
  };
}

// --- fuentes (Poppins, OFL — satori las embebe como trazos, no depende de
// fuentes instaladas en el servidor) ---
let fontsPromise: Promise<{ name: string; data: Buffer; weight: 400 | 600 | 700; style: "normal" }[]> | null = null;
function loadFonts() {
  if (!fontsPromise) {
    const dir = path.join(process.cwd(), "assets", "fonts");
    fontsPromise = Promise.all(
      (
        [
          ["Poppins-Regular.ttf", 400],
          ["Poppins-SemiBold.ttf", 600],
          ["Poppins-Bold.ttf", 700],
        ] as const
      ).map(async ([file, weight]) => ({
        name: "Poppins",
        data: await readFile(path.join(dir, file)),
        weight,
        style: "normal" as const,
      }))
    );
  }
  return fontsPromise;
}

// --- logo: descarga + pasa a 1-bit con difuminado Floyd–Steinberg, que es
// lo que mejor conserva un logo a color en una térmica ---
type LogoBitmap = { px: Uint8Array; width: number; height: number };
const LOGO_TTL_MS = 60 * 60 * 1000;
const LOGO_CACHE_MAX = 200;
const logoCache = new Map<string, { at: number; value: LogoBitmap | null }>();

// El logo casi nunca cambia: se descarga y se pasa a 1 bit una sola vez por hora.
async function logoBitmap(logoUrl: string): Promise<LogoBitmap | null> {
  const hit = logoCache.get(logoUrl);
  if (hit && Date.now() - hit.at < LOGO_TTL_MS) return hit.value;
  const value = await buildLogoBitmap(logoUrl);
  if (logoCache.size >= LOGO_CACHE_MAX) logoCache.delete(logoCache.keys().next().value as string);
  // Un fallo también se recuerda un rato, para no reintentar la descarga en cada consulta.
  logoCache.set(logoUrl, { at: Date.now(), value });
  return value;
}

async function buildLogoBitmap(logoUrl: string): Promise<LogoBitmap | null> {
  try {
    const res = await fetch(logoUrl, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const input = Buffer.from(await res.arrayBuffer());
    const { data, info } = await sharp(input)
      .flatten({ background: "#ffffff" })
      .resize({ width: 300, height: 170, fit: "inside", withoutEnlargement: false })
      .grayscale()
      .normalise()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width, height } = info;
    const px = Float32Array.from(data);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const old = px[i];
        const next = old < 140 ? 0 : 255;
        px[i] = next;
        const err = old - next;
        if (x + 1 < width) px[i + 1] += (err * 7) / 16;
        if (y + 1 < height) {
          if (x > 0) px[i + width - 1] += (err * 3) / 16;
          px[i + width] += (err * 5) / 16;
          if (x + 1 < width) px[i + width + 1] += err / 16;
        }
      }
    }
    return { px: Uint8Array.from(px, (v) => (v < 128 ? 0 : 255)), width, height };
  } catch {
    // Mejor un recibo sin logo que ninguno.
    return null;
  }
}

async function logoDataUri(logoUrl: string): Promise<{ src: string; width: number; height: number } | null> {
  const bmp = await logoBitmap(logoUrl);
  if (!bmp) return null;
  const png = await sharp(Buffer.from(bmp.px), { raw: { width: bmp.width, height: bmp.height, channels: 1 } }).png().toBuffer();
  return { src: `data:image/png;base64,${png.toString("base64")}`, width: bmp.width, height: bmp.height };
}

/** Imagen lista para `GS v 0` (1 = negro, MSB primero), de ancho múltiplo de 8. */
export interface EscposRaster {
  bytesPerRow: number;
  height: number;
  dataBase64: string;
}

function packRaster(width: number, height: number, isBlack: (x: number, y: number) => boolean): EscposRaster {
  const bytesPerRow = Math.ceil(width / 8);
  const packed = Buffer.alloc(bytesPerRow * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (isBlack(x, y)) packed[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
  }
  return { bytesPerRow, height, dataBase64: packed.toString("base64") };
}

/** Logo del negocio para imprimir como imagen en una térmica (null si no hay o falla). */
export async function logoRaster(logoUrl: string): Promise<EscposRaster | null> {
  const bmp = await logoBitmap(logoUrl);
  if (!bmp) return null;
  return packRaster(bmp.width, bmp.height, (x, y) => bmp.px[y * bmp.width + x] === 0);
}

/** QR como imagen, para impresoras que no traen el comando nativo de QR. */
export function qrRaster(url: string, scale = 6, margin = 4): EscposRaster | null {
  try {
    const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    const side = (n + margin * 2) * scale;
    return packRaster(side, side, (x, y) => {
      const mx = Math.floor(x / scale) - margin;
      const my = Math.floor(y / scale) - margin;
      return mx >= 0 && my >= 0 && mx < n && my < n && qr.modules.data[my * n + mx] === 1;
    });
  } catch {
    return null;
  }
}

// --- formato ---
export const money = (symbol: string, n: number) => `${symbol}${n.toFixed(2)}`;

export function formatDate(date: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: RECEIPT_TIMEZONE,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  const h24 = Number(parts.hour);
  const period = h24 >= 12 ? "p.m." : "a.m.";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${parts.day}-${parts.month}-${parts.year}, ${h12}:${parts.minute} ${period}`;
}

// --- árbol de satori (objetos planos, sin JSX) ---
type Style = Record<string, string | number>;
type Node = { type: string; props: { style?: Style; children?: unknown; [k: string]: unknown } };
const el = (type: string, style: Style, children?: unknown, extra: Record<string, unknown> = {}): Node => ({
  type,
  props: { style, children, ...extra },
});
const text = (value: string, style: Style) => el("div", { display: "flex", ...style }, value);
const row = (left: unknown, right: unknown, style: Style = {}) =>
  el("div", { display: "flex", justifyContent: "space-between", alignItems: "flex-start", ...style }, [left, right]);
const divider = () => el("div", { display: "flex", height: 2, backgroundColor: "#000", marginTop: 12, marginBottom: 12 });

// Una mesa llamada solo con un número ("5") se imprime como "Mesa 5".
export function orderTypeLabel(d: Pick<ReceiptData, "fulfillment" | "tableName">): string {
  if (d.fulfillment === "TAKEOUT") return "Para llevar";
  if (d.fulfillment !== "DINE_IN") return d.fulfillment === "DELIVERY" ? "Delivery" : "Pickup";
  if (!d.tableName) return "Mesa";
  return /^\d+$/.test(d.tableName) ? `Mesa ${d.tableName}` : d.tableName;
}

// 7 puntos por cuadro ≈ 25 mm de lado en papel de 80 mm.
async function qrImage(url: string): Promise<{ src: string; side: number } | null> {
  try {
    const png = await QRCode.toBuffer(url, { errorCorrectionLevel: "M", margin: 4, scale: 7 });
    const { width } = await sharp(png).metadata();
    return width ? { src: `data:image/png;base64,${png.toString("base64")}`, side: width } : null;
  } catch {
    // Mejor un recibo sin QR que ninguno.
    return null;
  }
}

function buildTree(
  d: ReceiptData,
  logo: { src: string; width: number; height: number } | null,
  qr: { src: string; side: number } | null = null
): Node {
  const sym = d.currencySymbol;
  const isDineIn = d.fulfillment === "DINE_IN";
  const typeLabel = orderTypeLabel(d);

  const who: Node[] = [];
  if (isDineIn) {
    if (d.waiterName) who.push(text(`Mesero: ${d.waiterName}`, { fontWeight: 600, fontSize: 24 }));
  } else {
    who.push(text(`Cliente: ${d.customerName}`, { fontWeight: 600, fontSize: 24 }));
    if (d.customerPhone) who.push(text(d.customerPhone, { fontSize: 21 }));
    if (d.fulfillment === "DELIVERY" && d.deliveryAddress) who.push(text(d.deliveryAddress, { fontSize: 21 }));
  }

  const items = d.items.map((i) =>
    el("div", { display: "flex", flexDirection: "column", marginTop: 10 }, [
      row(
        text(`${i.quantity}× ${i.name}`, { fontWeight: 600, fontSize: 26, flex: 1, paddingRight: 12 }),
        text(money(sym, i.price * i.quantity), { fontWeight: 600, fontSize: 26 })
      ),
      ...i.addOns.map((a) => text(`+ ${a}`, { fontSize: 22, paddingLeft: 8 })),
      ...(i.notes ? [text(`“${i.notes}”`, { fontSize: 21, paddingLeft: 8, fontStyle: "italic" })] : []),
    ])
  );

  // La propina va aparte del total de la venta; cada pago la trae incluida en lo que
  // entregó el cliente.
  const tip = Math.round(d.payments.reduce((sum, p) => sum + (p.tipAmount ?? 0) * 100, 0)) / 100;
  const paymentRows: Node[] = [];
  for (const p of d.payments) {
    const due = p.amount + (p.tipAmount ?? 0);
    if (p.method !== "CASH") {
      paymentRows.push(row(text(p.method === "CARD" ? "Tarjeta" : "Transferencia", { fontSize: 24 }), text(money(sym, due), { fontSize: 24 })));
    } else {
      paymentRows.push(row(text("Efectivo", { fontSize: 24 }), text(money(sym, p.tendered ?? due), { fontSize: 24 })));
      if (p.tendered && p.tendered > due + 0.005) {
        paymentRows.push(row(text("Cambio", { fontSize: 24 }), text(money(sym, p.tendered - due), { fontSize: 24 })));
      }
    }
  }

  const refunds = d.refunds ?? [];
  const refundRows: Node[] = refunds.map((r) =>
    row(
      text(`Reembolso (${r.method === "CASH" ? "efectivo" : r.method === "CARD" ? "tarjeta" : "transferencia"})`, { fontSize: 24 }),
      text(`-${money(sym, r.amount)}`, { fontSize: 24 })
    )
  );
  if (refunds.length) {
    const net = d.total - refunds.reduce((sum, r) => sum + r.amount, 0);
    refundRows.push(row(text("Total neto", { fontWeight: 700, fontSize: 28 }), text(money(sym, net), { fontWeight: 700, fontSize: 28 }), { marginTop: 4 }));
  }

  return el(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      width: RECEIPT_WIDTH,
      padding: "24px 30px 20px 30px",
      backgroundColor: "#fff",
      color: "#000",
      fontFamily: "Poppins",
    },
    [
      ...(logo
        ? [el("div", { display: "flex", justifyContent: "center", marginBottom: 10 }, el("img", {}, undefined, { src: logo.src, width: logo.width, height: logo.height }))]
        : []),
      text(d.businessName, { fontWeight: 700, fontSize: 32, justifyContent: "center", textAlign: "center" }),
      ...(d.address ? [text(d.address, { fontSize: 22, justifyContent: "center", textAlign: "center" })] : []),
      text(typeLabel, { fontWeight: 700, fontSize: 32, justifyContent: "center", textAlign: "center", marginTop: 18, marginBottom: 14 }),
      ...(who.length ? [el("div", { display: "flex", flexDirection: "column" }, who)] : []),
      divider(),
      el("div", { display: "flex", flexDirection: "column" }, items),
      divider(),
      row(text("Total", { fontWeight: 700, fontSize: 30 }), text(money(sym, d.total), { fontWeight: 700, fontSize: 30 })),
      ...(tip > 0
        ? [
            row(text("Propina", { fontSize: 26 }), text(money(sym, tip), { fontSize: 26 }), { marginTop: 4 }),
            row(text("Total cobrado", { fontWeight: 700, fontSize: 28 }), text(money(sym, d.total + tip), { fontWeight: 700, fontSize: 28 }), { marginTop: 2 }),
          ]
        : []),
      // El equivalente en la moneda secundaria del último total (con propina, si hay),
      // más chico y sin negrilla.
      ...(d.secondary
        ? [text(money(d.secondary.symbol, (d.total + tip) * d.secondary.rate), { fontSize: 24, justifyContent: "flex-end" })]
        : []),
      el("div", { display: "flex", flexDirection: "column", marginTop: 6 }, paymentRows),
      ...(refundRows.length ? [divider(), el("div", { display: "flex", flexDirection: "column" }, refundRows)] : []),
      divider(),
      text(d.businessName, { fontWeight: 600, fontSize: 24, justifyContent: "center", textAlign: "center" }),
      ...(d.address || d.phone
        ? [text([d.address, d.phone].filter(Boolean).join(" · "), { fontSize: 19, justifyContent: "center", textAlign: "center" })]
        : []),
      row(text(formatDate(d.printedAt), { fontSize: 20 }), text(`#${d.orderCode}`, { fontSize: 20 }), { marginTop: 18 }),
      ...(qr && d.loyaltyQr
        ? [
            divider(),
            text("Escanea y suma tu sello", { fontWeight: 700, fontSize: 30, justifyContent: "center", textAlign: "center" }),
            el("div", { display: "flex", justifyContent: "center" }, el("img", {}, undefined, { src: qr.src, width: qr.side, height: qr.side })),
            text(`Un solo uso · hasta el ${formatDate(d.loyaltyQr.expiresAt)}`, { fontWeight: 600, fontSize: 21, justifyContent: "center", textAlign: "center" }),
          ]
        : []),
    ]
  );
}

export interface ReceiptRaster {
  width: number;
  height: number;
  bytesPerRow: number;
  /** 1 bit por punto, 1 = negro, MSB primero — listo para `GS v 0`. */
  data: Buffer;
  /** PNG en blanco y negro (solo para previsualizar/depurar). */
  png: Buffer;
}

export async function renderReceipt(d: ReceiptData): Promise<ReceiptRaster> {
  const logo = d.logoUrl ? await logoDataUri(d.logoUrl) : null;
  const qr = d.loyaltyQr ? await qrImage(d.loyaltyQr.url) : null;
  return rasterize(buildTree(d, logo, qr));
}

async function rasterize(tree: Node): Promise<ReceiptRaster> {
  const fonts = await loadFonts();
  const svg = await satori(tree as never, { width: RECEIPT_WIDTH, fonts });

  const base = sharp(Buffer.from(svg)).flatten({ background: "#ffffff" }).grayscale().threshold(150);
  const { data: gray, info } = await base.clone().raw().toBuffer({ resolveWithObject: true });
  const png = await base.clone().png().toBuffer();

  const { width, height } = info;
  const packed = Buffer.alloc(BYTES_PER_ROW * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width && x < RECEIPT_WIDTH; x++) {
      if (gray[y * width + x] < 128) packed[y * BYTES_PER_ROW + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { width, height, bytesPerRow: BYTES_PER_ROW, data: packed, png };
}

// --- Tickets de estación (comanda): se imprimen al aceptar el pedido ---

export interface StationTicketData {
  style: TicketStyle;
  businessName: string;
  stationName: string;
  currencySymbol: string;
  orderCode: string;
  fulfillment: "PICKUP" | "DELIVERY" | "DINE_IN" | "TAKEOUT";
  tableName: string | null;
  waiterName: string | null;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string | null;
  orderNotes: string | null;
  items: ReceiptData["items"];
  printedAt: Date;
  // Aviso de productos eliminados: no hay que prepararlos.
  voided?: boolean;
}

const centered = (value: string, style: Style) => text(value, { justifyContent: "center", textAlign: "center", ...style });
const column = (children: unknown[], style: Style = {}) => el("div", { display: "flex", flexDirection: "column", ...style }, children);
const ticketPage = (children: unknown[]) =>
  column(children, { width: RECEIPT_WIDTH, padding: "20px 24px 24px 24px", backgroundColor: "#fff", color: "#000", fontFamily: "Poppins" });
const noteBox = (value: string, fontSize: number) =>
  el("div", { display: "flex", border: "3px solid #000", padding: "8px 12px", marginTop: 8 }, [
    text(value, { fontWeight: 700, fontSize, flex: 1, wordBreak: "break-word" }),
  ]);

// Cocina: sin precios ni datos de contacto, todo grande.
function buildKitchenTree(d: StationTicketData): Node {
  const who = d.fulfillment === "DINE_IN" ? (d.waiterName ? `Mesero: ${d.waiterName}` : null) : d.customerName;
  return ticketPage([
    ...(d.voided
      ? [
          column(
            [centered("ANULADO", { fontWeight: 700, fontSize: 72 }), centered("No preparar", { fontWeight: 600, fontSize: 32 })],
            { backgroundColor: "#000", color: "#fff", padding: "6px 0 14px 0", marginBottom: 14 }
          ),
        ]
      : []),
    centered(d.stationName.toUpperCase(), { fontWeight: 600, fontSize: 30 }),
    centered(orderTypeLabel(d), { fontWeight: 700, fontSize: 54 }),
    ...(who ? [centered(who, { fontWeight: 600, fontSize: 32 })] : []),
    row(text(`#${d.orderCode}`, { fontWeight: 700, fontSize: 30 }), text(formatDate(d.printedAt), { fontSize: 24, marginTop: 4 }), { marginTop: 8 }),
    divider(),
    column(
      d.items.map((i) =>
        column(
          [
            el("div", { display: "flex", alignItems: "flex-start" }, [
              text(`${i.quantity}×`, { fontWeight: 700, fontSize: 40, width: 80 }),
              text(i.name, { fontWeight: 700, fontSize: 40, flex: 1, wordBreak: "break-word" }),
            ]),
            ...i.addOns.map((a) => text(`+ ${a}`, { fontWeight: 600, fontSize: 34, paddingLeft: 80 })),
            ...(i.notes ? [noteBox(i.notes, 34)] : []),
          ],
          { marginBottom: 18 }
        )
      )
    ),
    ...(d.orderNotes ? [divider(), text("Nota del pedido", { fontSize: 28 }), noteBox(d.orderNotes, 34)] : []),
  ]);
}

// Caja y bar: toda la información, en los mismos tamaños que el recibo.
function buildFullTree(d: StationTicketData): Node {
  const sym = d.currencySymbol;
  const who: Node[] = [];
  if (d.fulfillment === "DINE_IN") {
    if (d.waiterName) who.push(text(`Mesero: ${d.waiterName}`, { fontWeight: 600, fontSize: 24 }));
  } else {
    who.push(text(`Cliente: ${d.customerName}`, { fontWeight: 600, fontSize: 24 }));
    if (d.customerPhone) who.push(text(d.customerPhone, { fontSize: 21 }));
    if (d.fulfillment === "DELIVERY" && d.deliveryAddress) who.push(text(d.deliveryAddress, { fontSize: 21 }));
  }
  const total = d.items.reduce((sum, i) => sum + i.price * i.quantity, 0);

  return ticketPage([
    centered(d.businessName, { fontWeight: 700, fontSize: 28 }),
    centered(d.stationName.toUpperCase(), { fontWeight: 600, fontSize: 24 }),
    centered(orderTypeLabel(d), { fontWeight: 700, fontSize: 32, marginTop: 10, marginBottom: 10 }),
    ...(who.length ? [column(who)] : []),
    divider(),
    column(
      d.items.map((i) =>
        column(
          [
            row(
              text(`${i.quantity}× ${i.name}`, { fontWeight: 600, fontSize: 26, flex: 1, paddingRight: 12 }),
              text(money(sym, i.price * i.quantity), { fontWeight: 600, fontSize: 26 })
            ),
            ...i.addOns.map((a) => text(`+ ${a}`, { fontSize: 22, paddingLeft: 8 })),
            ...(i.notes ? [text(`“${i.notes}”`, { fontSize: 21, paddingLeft: 8 })] : []),
          ],
          { marginTop: 10 }
        )
      )
    ),
    ...(d.orderNotes ? [text(`Nota del pedido: ${d.orderNotes}`, { fontSize: 22, marginTop: 12 })] : []),
    divider(),
    // Suma solo lo que va en este ticket: cada estación recibe sus productos.
    row(text("Total de este ticket", { fontWeight: 700, fontSize: 26 }), text(money(sym, total), { fontWeight: 700, fontSize: 26 })),
    row(text(formatDate(d.printedAt), { fontSize: 20 }), text(`#${d.orderCode}`, { fontSize: 20 }), { marginTop: 14 }),
  ]);
}

export function renderStationTicket(d: StationTicketData): Promise<ReceiptRaster> {
  // El aviso de anulado sale siempre grande y sin precios.
  return rasterize(d.style === "FULL" && !d.voided ? buildFullTree(d) : buildKitchenTree(d));
}
