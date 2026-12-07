import { randomBytes } from "crypto";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { issueRewardIfDue } from "./loyalty-reward";

// QR del recibo: cada pedido pagado tiene un código propio que suma un solo
// sello. El recibo es la prueba de la visita, así que no pide PIN.

export const CLAIM_HOURS = 48;
// Un sello por tarjeta cada 20 horas, medido por la fecha del recibo y no por
// la hora en que se escanea.
const HOURS_BETWEEN_STAMPS = 20;
const HOUR = 60 * 60_000;

// Sin caracteres que se confundan (0/O, 1/I/L).
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(randomBytes(12), (b) => ALPHABET[b % ALPHABET.length]).join("");

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://zertoo.app").replace(/\/$/, "");

/** Lo que lleva el QR del recibo, o null si ese recibo no debe tenerlo. */
export async function receiptClaimFor(orderId: string, tenantId: string): Promise<{ url: string; expiresAt: Date } | null> {
  const order = await db.menuOrder.findFirst({
    where: { id: orderId, tenantId },
    select: {
      paidAt: true,
      subtotal: true,
      total: true,
      refunds: { select: { id: true }, take: 1 },
      tenant: { select: { loyaltyEnabled: true, loyaltyReceiptQr: true, loyaltyMinAmount: true } },
    },
  });
  if (!order?.paidAt || order.total <= 0 || order.refunds.length) return null;
  if (!order.tenant.loyaltyEnabled || !order.tenant.loyaltyReceiptQr) return null;
  // El mínimo se compara con los productos (el envío no cuenta). Si no llega,
  // el recibo sale sin QR (con margen por los decimales).
  if (order.subtotal < order.tenant.loyaltyMinAmount - 0.001) return null;

  // Reimprimir muestra el mismo código: no se pueden fabricar sellos así.
  const claim = await db.loyaltyClaim.upsert({
    where: { orderId },
    update: {},
    create: {
      tenantId,
      orderId,
      code: newCode(),
      visitAt: order.paidAt,
      expiresAt: new Date(order.paidAt.getTime() + CLAIM_HOURS * HOUR),
    },
  });
  if (claim.claimedAt || claim.expiresAt < new Date()) return null;
  return { url: `${siteUrl()}/q/${claim.code}`, expiresAt: claim.expiresAt };
}

export type ClaimStatus = "ok" | "invalid" | "used" | "expired" | "refunded";

export async function findClaim(code: string) {
  const claim = await db.loyaltyClaim.findUnique({
    where: { code: code.toUpperCase() },
    include: {
      order: { select: { status: true, refunds: { select: { id: true }, take: 1 } } },
      tenant: {
        select: {
          id: true, name: true, slug: true, logoUrl: true, walletLogoUrl: true, buttonColor: true, themeTextColor: true,
          suspended: true, loyaltyEnabled: true, loyaltyVisitsNeeded: true, loyaltyReward: true,
        },
      },
    },
  });
  if (!claim || claim.tenant.suspended || !claim.tenant.loyaltyEnabled) return { status: "invalid" as ClaimStatus, claim: null };
  let status: ClaimStatus = "ok";
  if (claim.order.refunds.length || claim.order.status === "CANCELLED" || claim.order.status === "REJECTED") status = "refunded";
  else if (claim.claimedAt) status = "used";
  else if (claim.expiresAt < new Date()) status = "expired";
  return { status, claim };
}

class Rejected extends Error {
  constructor(public reason: "used" | "already_today" | "card_not_found") {
    super(reason);
  }
}

interface Redemption {
  claimId: string;
  tenantId: string;
  visitAt: Date;
  who: { cardId: string } | { name: string; email: string };
  consent: boolean;
  language: string;
}

/** Usa el código y suma el sello. Todo o nada: si se rechaza, el código sigue sin usar. */
export async function redeemClaim(params: Redemption) {
  try {
    return await attempt(params);
  } catch (err) {
    // Dos peticiones crearon a la vez la misma tarjeta nueva: ya existe, se repite.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return attempt(params);
    throw err;
  }
}

async function attempt(params: Redemption) {
  const { claimId, tenantId, visitAt, who, consent, language } = params;
  try {
    const result = await db.$transaction(async (tx) => {
      // Se marca primero: dos toques a la vez no pueden usar el mismo código.
      const taken = await tx.loyaltyClaim.updateMany({ where: { id: claimId, claimedAt: null }, data: { claimedAt: new Date() } });
      if (taken.count !== 1) throw new Rejected("used");

      const found =
        "cardId" in who
          ? await tx.loyaltyCard.findFirst({ where: { id: who.cardId, tenantId } })
          : await tx.loyaltyCard.upsert({
              where: { tenantId_customerEmail: { tenantId, customerEmail: who.email } },
              update: {},
              create: { tenantId, customerEmail: who.email, customerName: who.name, lastVisitAt: visitAt },
            });
      if (!found) throw new Rejected("card_not_found");

      // Se bloquea la tarjeta para que dos recibos a la vez no se salten el límite.
      await tx.$queryRaw`SELECT id FROM loyalty_cards WHERE id = ${found.id} FOR UPDATE`;
      const current = await tx.loyaltyCard.findUniqueOrThrow({ where: { id: found.id } });
      const near = await tx.loyaltyVisit.count({
        where: {
          cardId: current.id,
          type: "STAMP",
          createdAt: {
            gt: new Date(visitAt.getTime() - HOURS_BETWEEN_STAMPS * HOUR),
            lt: new Date(visitAt.getTime() + HOURS_BETWEEN_STAMPS * HOUR),
          },
        },
      });
      if (near > 0) throw new Rejected("already_today");

      await tx.loyaltyClaim.update({ where: { id: claimId }, data: { cardId: current.id } });
      const stamped = await tx.loyaltyCard.update({
        where: { id: current.id },
        data: {
          stamps: { increment: 1 },
          lastVisitAt: current.lastVisitAt > visitAt ? current.lastVisitAt : visitAt,
          ...(consent && !current.marketingConsentAt ? { marketingConsentAt: new Date() } : {}),
          // El historial guarda cuándo fue la visita, no cuándo se escaneó.
          visits: { create: { tenantId, type: "STAMP", source: "receipt", createdAt: visitAt } },
        },
      });
      const issued = await issueRewardIfDue(tx, tenantId, current.id, language);
      return { card: issued?.card ?? stamped, rewardId: issued?.rewardId };
    });
    return { ok: true as const, ...result };
  } catch (err) {
    if (err instanceof Rejected) return { ok: false as const, reason: err.reason };
    throw err;
  }
}
