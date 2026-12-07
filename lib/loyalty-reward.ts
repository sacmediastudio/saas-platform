import { randomBytes } from "crypto";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { lockOrder } from "./order-payments";
import { sendRewardCodeEmail } from "./email";

// Premio con código. Al completar la tarjeta se emite un código de un solo uso,
// se envía por correo y la tarjeta empieza de nuevo. En la caja se canjea por un
// producto que no está en el menú y entra en la cuenta en 0.

export const REWARD_DAYS = 30;
const REMIND_DAYS_BEFORE = 5;
const DAY = 24 * 60 * 60_000;
// Sin 0/O ni 1/I/L: el código se lee en voz alta y se escribe a mano.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const OPEN_STATUSES = ["NEW", "ACCEPTED", "PREPARING", "READY"] as const;

const newCode = () => Array.from(randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join("");
export const normalizeCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const formatCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** Lo que hay que traer de un premio para saber en qué estado está. */
export const REWARD_STATE_SELECT = {
  expiresAt: true,
  orderItem: { select: { order: { select: { status: true } } } },
} satisfies Prisma.LoyaltyRewardSelect;

type RewardStateInput = { expiresAt: Date; orderItem: { order: { status: string } } | null };

export function rewardState(reward: RewardStateInput, now = new Date()): "available" | "used" | "expired" {
  const status = reward.orderItem?.order.status;
  if (status && status !== "CANCELLED" && status !== "REJECTED") return "used";
  return reward.expiresAt < now ? "expired" : "available";
}

/**
 * Va dentro de la transacción que suma el sello. Si la tarjeta quedó completa y
 * el negocio usa códigos, emite el premio y descuenta los sellos. Devuelve null
 * si no corresponde (la tarjeta se queda como está).
 */
export async function issueRewardIfDue(tx: Prisma.TransactionClient, tenantId: string, cardId: string, language: string) {
  const tenant = await tx.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: {
      loyaltyVisitsNeeded: true,
      loyaltyRewardCodes: true,
      loyaltyRewardItem: true,
      loyaltyRewardDescription: true,
      loyaltyRewardImageUrl: true,
    },
  });
  if (!tenant.loyaltyRewardCodes || !tenant.loyaltyRewardItem) return null;

  const needed = tenant.loyaltyVisitsNeeded;
  const taken = await tx.loyaltyCard.updateMany({
    where: { id: cardId, stamps: { gte: needed } },
    data: { stamps: { decrement: needed } },
  });
  if (taken.count !== 1) return null;

  const reward = await tx.loyaltyReward.create({
    data: {
      tenantId,
      cardId,
      code: newCode(),
      name: tenant.loyaltyRewardItem,
      description: tenant.loyaltyRewardDescription,
      imageUrl: tenant.loyaltyRewardImageUrl,
      language: language === "en" ? "en" : "es",
      expiresAt: new Date(Date.now() + REWARD_DAYS * DAY),
    },
    select: { id: true },
  });
  const card = await tx.loyaltyCard.findUniqueOrThrow({ where: { id: cardId } });
  return { rewardId: reward.id, card };
}

/** Envía (o reenvía) el código. No lanza errores: el sello ya quedó guardado. */
export async function sendReward(rewardId: string, { reminder = false } = {}) {
  try {
    const reward = await db.loyaltyReward.findUnique({
      where: { id: rewardId },
      include: {
        card: { select: { customerEmail: true, customerName: true } },
        tenant: { select: { name: true, timezone: true } },
      },
    });
    if (!reward) return;
    await sendRewardCodeEmail({
      to: reward.card.customerEmail,
      customerName: reward.card.customerName,
      businessName: reward.tenant.name,
      reward: reward.name,
      description: reward.description,
      imageUrl: reward.imageUrl,
      code: formatCode(reward.code),
      expiresAt: reward.expiresAt,
      timezone: reward.tenant.timezone,
      language: reward.language,
      reminder,
    });
  } catch (err) {
    console.error("No se pudo enviar el correo del premio:", err);
  }
}

/** Premios que esa tarjeta todavía puede usar (sin los códigos). */
export async function pendingRewards(cardId: string) {
  const rewards = await db.loyaltyReward.findMany({
    where: { cardId, expiresAt: { gt: new Date() } },
    orderBy: { expiresAt: "asc" },
    select: { id: true, name: true, ...REWARD_STATE_SELECT },
  });
  return rewards.filter((r) => rewardState(r) === "available").map(({ id, name, expiresAt }) => ({ id, name, expiresAt }));
}

export type RewardProblem = "NOT_FOUND" | "USED" | "EXPIRED" | "ORDER_CLOSED";

class Rejected extends Error {
  constructor(public problem: RewardProblem) {
    super(problem);
  }
}

const withDetails = {
  ...REWARD_STATE_SELECT,
  id: true,
  cardId: true,
  name: true,
  description: true,
  imageUrl: true,
  redeemedAt: true,
  card: { select: { customerName: true, customerEmail: true } },
} satisfies Prisma.LoyaltyRewardSelect;

async function loadUsable(client: Prisma.TransactionClient, tenantId: string, code: string) {
  const reward = await client.loyaltyReward.findFirst({ where: { tenantId, code: normalizeCode(code) }, select: withDetails });
  if (!reward) throw new Rejected("NOT_FOUND");
  const state = rewardState(reward);
  if (state !== "available") throw new Rejected(state === "used" ? "USED" : "EXPIRED");
  return reward;
}

async function reply<T>(run: () => Promise<T>) {
  try {
    return { ok: true as const, ...(await run()) };
  } catch (err) {
    if (err instanceof Rejected) return { ok: false as const, problem: err.problem };
    throw err;
  }
}

/** La caja revisa el código antes de usarlo. */
export function checkReward(tenantId: string, code: string) {
  return reply(async () => {
    const r = await loadUsable(db, tenantId, code);
    return {
      reward: {
        name: r.name,
        description: r.description,
        imageUrl: r.imageUrl,
        customerName: r.card.customerName ?? r.card.customerEmail,
        expiresAt: r.expiresAt,
      },
    };
  });
}

/**
 * Usa el código: agrega el premio en 0 a una cuenta abierta, o crea una cuenta
 * «para llevar» solo con el premio.
 */
export function redeemReward(params: { tenantId: string; code: string; orderId?: string; userId: string }) {
  const { tenantId, code, orderId, userId } = params;
  return reply(async () => {
    const order = await db.$transaction(async (tx) => {
      const found = await loadUsable(tx, tenantId, code);
      // Se bloquea el premio y se vuelve a leer: dos equipos a la vez no
      // pueden usar el mismo código.
      await tx.$queryRaw`SELECT id FROM loyalty_rewards WHERE id = ${found.id} FOR UPDATE`;
      const reward = await loadUsable(tx, tenantId, code);

      const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { loyaltyRewardStationId: true } });
      const station = tenant.loyaltyRewardStationId
        ? await tx.preparationStation.findFirst({ where: { id: tenant.loyaltyRewardStationId, tenantId }, select: { id: true } })
        : null;
      const line = { name: `Premio: ${reward.name}`, price: 0, quantity: 1, stationId: station?.id ?? null };
      const now = new Date();

      let targetId: string;
      let itemId: string;
      if (orderId) {
        await lockOrder(tx, orderId);
        const open = await tx.menuOrder.findFirst({
          where: { id: orderId, tenantId, paidAt: null, status: { in: [...OPEN_STATUSES] } },
          select: { id: true },
        });
        if (!open) throw new Rejected("ORDER_CLOSED");
        targetId = open.id;
        itemId = (await tx.menuOrderItem.create({ data: { ...line, orderId: targetId }, select: { id: true } })).id;
        // Hay algo nuevo que preparar: un pedido «Listo» vuelve a preparación.
        await tx.menuOrder.updateMany({ where: { id: targetId, status: "READY" }, data: { status: "PREPARING", preparingAt: now } });
      } else {
        const created = await tx.menuOrder.create({
          data: {
            tenantId,
            fulfillment: "TAKEOUT",
            customerName: reward.card.customerName ?? "Premio",
            customerEmail: "",
            customerPhone: "",
            status: "PREPARING",
            acceptedAt: now,
            preparingAt: now,
            subtotal: 0,
            deliveryFee: 0,
            total: 0,
            items: { create: line },
          },
          select: { id: true, items: { select: { id: true } } },
        });
        targetId = created.id;
        itemId = created.items[0].id;
      }

      await tx.loyaltyReward.update({
        where: { id: reward.id },
        data: { orderItemId: itemId, redeemedAt: reward.redeemedAt ?? now, redeemedById: userId },
      });
      // La primera vez que se usa cuenta como canje. Si la cuenta se anuló y el
      // código se vuelve a usar, no se cuenta dos veces.
      if (!reward.redeemedAt) {
        await tx.loyaltyCard.update({
          where: { id: reward.cardId },
          data: {
            rewardsRedeemed: { increment: 1 },
            visits: { create: { tenantId, type: "REDEEM", source: "orders" } },
          },
        });
      }
      return tx.menuOrder.findUniqueOrThrow({ where: { id: targetId }, include: { items: true, payments: true } });
    });
    return { order };
  });
}

/** Recordatorio de los premios que están por vencer. Se puede repetir sin duplicar correos. */
export async function sendRewardReminders() {
  const now = new Date();
  const due = await db.loyaltyReward.findMany({
    where: { remindedAt: null, expiresAt: { gt: now, lt: new Date(now.getTime() + REMIND_DAYS_BEFORE * DAY) } },
    select: { id: true, ...REWARD_STATE_SELECT },
    take: 100,
  });
  let sent = 0;
  for (const reward of due) {
    if (rewardState(reward) !== "available") continue;
    // Se marca antes de enviar: es preferible perder un recordatorio a repetirlo.
    const mine = await db.loyaltyReward.updateMany({ where: { id: reward.id, remindedAt: null }, data: { remindedAt: new Date() } });
    if (mine.count !== 1) continue;
    await sendReward(reward.id, { reminder: true });
    sent++;
  }
  return sent;
}
