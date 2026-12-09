import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePrintBridgeAuth } from "@/lib/print-bridge-auth";
import { withAuthErrors } from "@/lib/api-route";
import { CURRENCY_SYMBOL, loadReceiptData, logoRaster, qrRaster, renderReceipt, renderStationTicket, type StationTicketData } from "@/lib/receipt-render";
import { receiptDoc, stationTicketDoc, type PrintDoc } from "@/lib/print-doc";
import { printFormatFor } from "@/lib/print-format";
import { ticketStyleFor } from "@/lib/ticket-style";
import { encodeTicketAck } from "@/lib/print-ticket-ack";
import { receiptClaimFor } from "@/lib/loyalty-claim";
import { placeName } from "@/lib/order-place";

// Para saber qué clientes consultan (la app de iPad o el programa de computadora) y
// cómo se identifican: una línea por negocio y formato cada hora, sin datos del cliente.
const loggedClients = new Map<string, number>();
function logClientOnce(tenantId: string, format: string, userAgent: string | null) {
  const key = `${tenantId}:${format}`;
  const now = Date.now();
  if (now - (loggedClients.get(key) ?? 0) < 60 * 60_000) return;
  loggedClients.set(key, now);
  console.log(`print-bridge: negocio ${tenantId.slice(-6)} consulta como ${format}, User-Agent: ${JSON.stringify((userAgent ?? "").slice(0, 120))}`);
}

// GET /api/print-bridge/jobs — el Print Bridge (proceso en la red del
// restaurante, ver zertoo-print-bridge/README.md) hace polling acá
// cada pocos segundos. Devuelve, agrupadas por estación, las líneas de
// pedidos aceptados que todavía no se imprimieron.
export async function GET(req: Request) {
  return withAuthErrors(async () => {
    const tenantId = await requirePrintBridgeAuth(req);

    const orders = await db.menuOrder.findMany({
      where: {
        tenantId,
        status: { in: ["ACCEPTED", "PREPARING"] },
        items: { some: { printedAt: null } },
      },
      include: {
        items: { where: { printedAt: null }, orderBy: { id: "asc" } },
        table: { select: { name: true } },
        waiter: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    // Productos eliminados cuyo ticket ya había salido: la estación recibe
    // un aviso de «anulado», aunque el pedido ya no esté en preparación.
    const voids = await db.orderItemVoid.findMany({
      where: { tenantId, printedAt: null },
      include: { order: { include: { table: { select: { name: true } }, waiter: { select: { name: true } } } } },
      orderBy: { createdAt: "asc" },
      take: 50,
    });

    const stationIds = [
      ...new Set(
        [...orders.flatMap((o) => o.items), ...voids].map((i) => i.stationId).filter((id): id is string => Boolean(id))
      ),
    ];
    const stations = stationIds.length
      ? await db.preparationStation.findMany({
          where: { id: { in: stationIds }, tenantId },
          include: { printers: true },
        })
      : [];
    const stationById = new Map(stations.map((s) => [s.id, s]));

    // Tres maneras de recibir los tickets (ver lib/print-format.ts):
    //  - `escpos` (programa de computadora, versión 2.1 o más): en `jobs[].doc` y
    //    `receiptDocs` llegan los documentos en bloques, que el programa convierte
    //    a ESC/POS con la letra de la impresora. El servidor no dibuja nada pesado:
    //    solo el logo, que se guarda en caché, y el QR.
    //  - `image` (la app de iPad, y quien no se identifique): tickets y recibos
    //    dibujados como imagen.
    //  - `text` (programa de computadora antiguo): texto plano en `jobs`, como siempre.
    const format = printFormatFor(req.headers);
    logClientOnce(tenantId, format, req.headers.get("user-agent"));
    const sendDocs = format === "escpos";
    const sendTicketsAsImage = format === "image";
    const tenant =
      sendTicketsAsImage || sendDocs
        ? await db.tenant.findUnique({ where: { id: tenantId }, select: { name: true, currency: true } })
        : null;
    const imageTickets: {
      orderId: string;
      printer: { ipAddress: string; port: number } | null;
      bytesPerRow?: number;
      height?: number;
      dataBase64?: string;
    }[] = [];

    type TicketOrder = (typeof voids)[number]["order"];
    type TicketLine = { id: string; name: string; quantity: number; price: number; addOns: unknown; notes: string | null; stationId: string | null };

    function buildJobs(order: TicketOrder, lines: TicketLine[], voided: boolean) {
      const byStation = new Map<string, TicketLine[]>();
      for (const item of lines) {
        const key = item.stationId ?? "__unassigned__";
        if (!byStation.has(key)) byStation.set(key, []);
        byStation.get(key)!.push(item);
      }
      return Array.from(byStation.entries()).map(([key, items]) => {
        const station = key === "__unassigned__" ? null : stationById.get(key);
        // MVP: una sola impresora por estación — si hay más de una
        // registrada, se usa la primera (ampliar cuando haga falta).
        const printer = station?.printers[0] ?? null;
        const stationName = station?.name ?? "Sin estación";
        return {
          orderId: order.id,
          stationId: station?.id ?? null,
          stationName: voided ? `ANULADO - ${stationName}` : stationName,
          printer: printer ? { ipAddress: printer.ipAddress, port: printer.port } : null,
          items: items.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, addOns: i.addOns, notes: i.notes })),
          source: { order, station, items, voided },
        };
      });
    }

    const voidsByOrder = new Map<string, typeof voids>();
    for (const v of voids) {
      if (!voidsByOrder.has(v.orderId)) voidsByOrder.set(v.orderId, []);
      voidsByOrder.get(v.orderId)!.push(v);
    }
    // Los anulados van primero, para que lleguen antes que su reemplazo.
    const allJobs = [
      ...Array.from(voidsByOrder.values()).flatMap((list) => buildJobs(list[0].order, list, true).filter((j) => j.printer)),
      ...orders.flatMap((order) => buildJobs(order, order.items, false)),
    ];

    function ticketDataFor(source: (typeof allJobs)[number]["source"], station: { name: string; ticketStyle: string | null }): StationTicketData {
      const { order, items, voided } = source;
      return {
        style: ticketStyleFor(station),
        businessName: tenant!.name,
        stationName: station.name,
        voided,
        currencySymbol: CURRENCY_SYMBOL[tenant!.currency] ?? `${tenant!.currency} `,
        orderCode: order.id.slice(-5).toUpperCase(),
        fulfillment: order.fulfillment,
        tableName: placeName(order),
        waiterName: order.waiter?.name ?? null,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        deliveryAddress: order.deliveryAddress,
        orderNotes: voided ? null : order.notes,
        items: items.map((i) => ({
          name: i.name,
          quantity: i.quantity,
          price: i.price,
          addOns: Array.isArray(i.addOns) ? (i.addOns as { name: string }[]).map((a) => a.name) : [],
          notes: i.notes,
        })),
        printedAt: new Date(),
      };
    }

    const jobs: (Omit<(typeof allJobs)[number], "source"> & { doc?: PrintDoc })[] = [];
    for (const { source, ...job } of allJobs) {
      if (!tenant || !job.printer) {
        jobs.push(job);
        continue;
      }
      if (sendDocs) {
        // Sin estación asignada también sale, con el estilo que sale del nombre.
        const station = source.station ?? { name: "Sin estación", ticketStyle: null };
        jobs.push({ ...job, doc: stationTicketDoc(ticketDataFor(source, station)) });
        continue;
      }
      if (!source.station) {
        jobs.push(job);
        continue;
      }
      try {
        const raster = await renderStationTicket(ticketDataFor(source, source.station));
        imageTickets.push({
          orderId: encodeTicketAck(source.order.id, source.items.map((i) => i.id)),
          printer: job.printer,
          bytesPerRow: raster.bytesPerRow,
          height: raster.height,
          dataBase64: raster.data.toString("base64"),
        });
      } catch (err) {
        // Si falla el dibujo, el ticket sale igual como texto.
        console.error("No se pudo dibujar un ticket de estación:", err);
        jobs.push(job);
      }
    }

    // Recibos del cliente pendientes (pedido ya pagado, ver
    // lib/order-payments.ts). Se renderizan a imagen acá para que la app
    // solo mande bytes — ver lib/receipt-render.ts. Un fallo del recibo
    // nunca debe tumbar los tickets de cocina de arriba.
    const receipts: {
      orderId: string;
      printer: { ipAddress: string; port: number } | null;
      bytesPerRow?: number;
      height?: number;
      dataBase64?: string;
    }[] = [];
    // Modo `escpos`: el mismo recibo como documento en bloques.
    const receiptDocs: { orderId: string; printer: { ipAddress: string; port: number } | null; doc: PrintDoc }[] = [];
    try {
      const pending = await db.menuOrder.findMany({
        where: { tenantId, receiptPrintPending: true, paidAt: { not: null } },
        select: { id: true },
        orderBy: { paidAt: "asc" },
        take: 5,
      });
      if (pending.length > 0) {
        // La impresora marcada "Imprime recibos". Si no hay ninguna marcada,
        // la primera por nombre que no sea de cocina (el recibo lleva precios);
        // y si solo hay de cocina, la primera por nombre.
        const printers = await db.printer.findMany({
          where: { tenantId },
          include: { station: { select: { name: true, ticketStyle: true } } },
          orderBy: { name: "asc" },
        });
        const printer =
          printers.find((p) => p.printsReceipts) ??
          printers.find((p) => !p.station || ticketStyleFor(p.station) === "FULL") ??
          printers[0];
        for (const { id } of pending) {
          if (!printer) {
            if (sendDocs) receiptDocs.push({ orderId: id, printer: null, doc: [] });
            else receipts.push({ orderId: id, printer: null });
            continue;
          }
          const data = await loadReceiptData(id, tenantId);
          if (!data) continue;
          // El QR de sellos nunca debe impedir que salga el recibo.
          data.loyaltyQr = await receiptClaimFor(id, tenantId).catch((err) => {
            console.error("No se pudo preparar el QR de sellos:", err);
            return null;
          });
          if (sendDocs) {
            // El logo sale de la caché; el QR es instantáneo. Sin ellos el recibo sale igual.
            const [logo, qr] = await Promise.all([
              data.logoUrl ? logoRaster(data.logoUrl) : null,
              data.loyaltyQr ? qrRaster(data.loyaltyQr.url) : null,
            ]);
            receiptDocs.push({
              orderId: id,
              printer: { ipAddress: printer.ipAddress, port: printer.port },
              doc: receiptDoc(data, { logo, qr }),
            });
            continue;
          }
          const raster = await renderReceipt(data);
          receipts.push({
            orderId: id,
            printer: { ipAddress: printer.ipAddress, port: printer.port },
            bytesPerRow: raster.bytesPerRow,
            height: raster.height,
            dataBase64: raster.data.toString("base64"),
          });
        }
      }
    } catch (err) {
      console.error("No se pudieron preparar los recibos pendientes:", err);
    }

    return NextResponse.json({ jobs, receipts: [...imageTickets, ...receipts], ...(sendDocs ? { receiptDocs } : {}) });
  });
}
