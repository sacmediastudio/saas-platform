import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import type { CashSession, CashMovement } from "@prisma/client";
import { db } from "./db";
import { requirePermission } from "./auth";
import { requireModuleEnabled } from "./modules";
import { withAuthErrors } from "./api-route";
import { checkAdminPin } from "./admin-pin";
import { checkCashPin } from "./cash-pin";
import { ORDER_PAYMENT_CORS, orderJson as json } from "./order-payments";
import { cashTotals, inMainCurrency, type CashTotals } from "./cash-math";

// Caja de Zertoo Orders: abrir, anotar entradas y salidas y cerrar. El conteo es
// a ciegas: nada de lo que ve el cajero incluye el efectivo esperado ni las
// ventas. Eso solo sale con el código de administrador (o en el panel del dueño).
//
// Los errores devuelven 400/409 (nunca 401, que en la app cierra la sesión) con
// un `code` estable.

const fail = (code: string, error: string, status = 400) => json({ error, code }, status);

async function requireCashAccess() {
  const session = await requirePermission("ORDERS");
  await requireModuleEnabled(session.tenantId, "ORDERS");
  return session;
}

const money = z.number().finite().min(0).max(1_000_000);
const name = z.string().trim().min(1).max(60);

// La app manda el PIN; las versiones anteriores mandan el nombre escrito.
const openSchema = z
  .object({ cashier: name.optional(), pin: z.string().regex(/^\d{4}$/).optional(), main: money, secondary: money.default(0) })
  .refine((d) => d.pin || d.cashier);
const movementSchema = z.object({
  sessionId: z.string().min(1),
  direction: z.enum(["IN", "OUT"]),
  amount: money.refine((n) => n > 0),
  currency: z.string().min(1).max(8),
  reason: z.string().trim().min(1).max(200),
});
const closeSchema = z.object({
  sessionId: z.string().min(1),
  cashier: name,
  main: money,
  secondary: money.default(0),
  note: z.string().trim().max(300).optional(),
});
const pinSchema = z.object({ pin: z.string().regex(/^\d{4}$/) });

const num = (d: Prisma.Decimal | null) => (d === null ? null : d.toNumber());

/** Monedas configuradas hoy en el negocio; la segunda solo cuenta si tiene tasa. */
async function currencies(tenantId: string) {
  const t = await db.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { currency: true, secondaryCurrencyCode: true, secondaryCurrencyRate: true },
  });
  const hasSecond = !!t.secondaryCurrencyCode && !!t.secondaryCurrencyRate && t.secondaryCurrencyRate > 0 && t.secondaryCurrencyCode !== t.currency;
  return {
    currency: t.currency,
    secondaryCurrency: hasSecond ? t.secondaryCurrencyCode : null,
    secondaryRate: hasSecond ? t.secondaryCurrencyRate : null,
  };
}

/** Propina sugerida al cobrar: activada o no y con qué porcentajes. */
export async function tipsConfig(tenantId: string) {
  const t = await db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { tipsEnabled: true, tipPercents: true } });
  return { enabled: t.tipsEnabled, percents: t.tipPercents };
}

// Lo que puede ver el cajero de la caja abierta.
function toOpenView(s: CashSession & { movements: CashMovement[] }) {
  return {
    id: s.id,
    openedAt: s.openedAt,
    openedByName: s.openedByName,
    currency: s.currency,
    secondaryCurrency: s.secondaryCurrency,
    secondaryRate: num(s.secondaryRate),
    openingMain: s.openingMain.toNumber(),
    openingSecondary: s.openingSecondary.toNumber(),
    movements: s.movements.map((m) => ({
      id: m.id,
      direction: m.direction,
      amount: m.amount.toNumber(),
      currency: m.currency,
      reason: m.reason,
      createdAt: m.createdAt,
    })),
  };
}

const withMovements = { movements: { orderBy: { createdAt: "asc" } } } satisfies Prisma.CashSessionInclude;

async function openSession(tenantId: string) {
  return db.cashSession.findUnique({ where: { openKey: tenantId }, include: withMovements });
}

/** GET /api/tenant/cash — la caja abierta, si hay. */
export function handleCashStatus() {
  return withAuthErrors(async () => {
    const session = await requireCashAccess();
    const [config, tips, open] = await Promise.all([currencies(session.tenantId), tipsConfig(session.tenantId), openSession(session.tenantId)]);
    return json({ ...config, tips, open: open ? toOpenView(open) : null });
  }, ORDER_PAYMENT_CORS);
}

/**
 * GET /api/tenant/cash/state — si hay caja abierta y la moneda del negocio, sin
 * montos. También lo consultan las cuentas de mesero, para no operar con la caja
 * cerrada.
 */
export function handleCashState() {
  return withAuthErrors(async () => {
    const session = await requirePermission("ORDERS").catch(() => requirePermission("WAITER"));
    await requireModuleEnabled(session.tenantId, "ORDERS");
    const [{ currency }, tips, open] = await Promise.all([
      currencies(session.tenantId),
      tipsConfig(session.tenantId),
      db.cashSession.findUnique({ where: { openKey: session.tenantId }, select: { id: true } }),
    ]);
    return json({ open: !!open, currency, tips });
  }, ORDER_PAYMENT_CORS);
}

/** POST /api/tenant/cash/pin — quién es el dueño del PIN. */
export function handleCashPin(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await requireCashAccess();
    const parsed = pinSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID_PIN_FORMAT", "PIN inválido");
    const check = await checkCashPin(session.tenantId, session.userId, parsed.data.pin);
    if (!check.ok) return fail(check.code, check.error, check.status);
    return json({ person: check.person });
  }, ORDER_PAYMENT_CORS);
}

/** POST /api/tenant/cash/open */
export function handleCashOpen(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await requireCashAccess();
    const parsed = openSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID", "Datos inválidos");

    const config = await currencies(session.tenantId);
    if (parsed.data.secondary > 0 && !config.secondaryCurrency) return fail("NO_SECOND_CURRENCY", "El negocio no tiene segunda moneda");

    let openedBy = { id: session.userId, name: parsed.data.cashier ?? "" };
    if (parsed.data.pin) {
      const check = await checkCashPin(session.tenantId, session.userId, parsed.data.pin);
      if (!check.ok) return fail(check.code, check.error, check.status);
      openedBy = check.person;
    }

    try {
      const created = await db.cashSession.create({
        data: {
          tenantId: session.tenantId,
          openKey: session.tenantId,
          ...config,
          openedById: openedBy.id,
          openedByName: openedBy.name,
          openingMain: parsed.data.main,
          openingSecondary: parsed.data.secondary,
        },
        include: withMovements,
      });
      return json({ open: toOpenView(created) });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return fail("ALREADY_OPEN", "Ya hay una caja abierta", 409);
      }
      throw err;
    }
  }, ORDER_PAYMENT_CORS);
}

/** Bloquea la caja hasta el fin de la transacción: cerrar y anotar no se cruzan. */
async function lockOpenSession(tx: Prisma.TransactionClient, id: string, tenantId: string) {
  await tx.$queryRaw`SELECT "id" FROM "cash_sessions" WHERE "id" = ${id} FOR UPDATE`;
  return tx.cashSession.findFirst({ where: { id, tenantId, closedAt: null } });
}

/** POST /api/tenant/cash/movements — entrada o salida de efectivo. */
export function handleCashMovement(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await requireCashAccess();
    const parsed = movementSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID", "Datos inválidos");
    const { sessionId, ...data } = parsed.data;

    const result = await db.$transaction(async (tx) => {
      const cash = await lockOpenSession(tx, sessionId, session.tenantId);
      if (!cash) return "CLOSED" as const;
      if (data.currency !== cash.currency && data.currency !== cash.secondaryCurrency) return "INVALID" as const;
      await tx.cashMovement.create({ data: { ...data, sessionId, createdById: session.userId } });
      return "OK" as const;
    });
    if (result === "CLOSED") return fail("ALREADY_CLOSED", "Esa caja ya está cerrada", 409);
    if (result === "INVALID") return fail("INVALID", "Moneda inválida");

    const open = await openSession(session.tenantId);
    return json({ open: open ? toOpenView(open) : null });
  }, ORDER_PAYMENT_CORS);
}

/** Ventas, reembolsos y movimientos desde que se abrió la caja hasta `until`. */
async function totalsFor(tx: Prisma.TransactionClient, cash: CashSession, until: Date): Promise<CashTotals> {
  const createdAt = { gte: cash.openedAt, lte: until };
  const [payments, refunds, movements] = await Promise.all([
    tx.orderPayment.findMany({ where: { createdAt, order: { tenantId: cash.tenantId } }, select: { method: true, amount: true, tipAmount: true } }),
    tx.orderRefund.findMany({ where: { createdAt, tenantId: cash.tenantId }, select: { method: true, amount: true } }),
    tx.cashMovement.findMany({ where: { sessionId: cash.id }, select: { direction: true, amount: true, currency: true } }),
  ]);
  return cashTotals({
    openingMain: cash.openingMain.toNumber(),
    openingSecondary: cash.openingSecondary.toNumber(),
    currency: cash.currency,
    rate: num(cash.secondaryRate),
    payments: payments.map(({ tipAmount, ...p }) => ({ ...p, tip: tipAmount })),
    refunds,
    movements: movements.map((m) => ({ direction: m.direction, amount: m.amount.toNumber(), currency: m.currency })),
  });
}

/** Efectivo cobrado (menos devuelto) con la caja cerrada, desde el cierre anterior. */
async function cashOutsideSessions(tx: Prisma.TransactionClient, cash: CashSession): Promise<number> {
  const previous = await tx.cashSession.findFirst({
    where: { tenantId: cash.tenantId, closedAt: { lte: cash.openedAt } },
    orderBy: { closedAt: "desc" },
    select: { closedAt: true },
  });
  if (!previous?.closedAt) return 0;
  const createdAt = { gt: previous.closedAt, lt: cash.openedAt };
  const [paid, refunded] = await Promise.all([
    tx.orderPayment.aggregate({ _sum: { amount: true, tipAmount: true }, where: { createdAt, method: "CASH", order: { tenantId: cash.tenantId } } }),
    tx.orderRefund.aggregate({ _sum: { amount: true }, where: { createdAt, method: "CASH", tenantId: cash.tenantId } }),
  ]);
  // La propina en efectivo también entró al cajón.
  return Math.round(((paid._sum.amount ?? 0) + (paid._sum.tipAmount ?? 0) - (refunded._sum.amount ?? 0)) * 100) / 100;
}

/** POST /api/tenant/cash/close — conteo a ciegas: responde solo lo contado. */
export function handleCashClose(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await requireCashAccess();
    const parsed = closeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID", "Datos inválidos");
    const { sessionId, cashier, main, secondary, note } = parsed.data;

    const result = await db.$transaction(async (tx) => {
      const cash = await lockOpenSession(tx, sessionId, session.tenantId);
      if (!cash) return "CLOSED" as const;
      if (secondary > 0 && !cash.secondaryCurrency) return "INVALID" as const;

      const closedAt = new Date();
      const totals = await totalsFor(tx, cash, closedAt);
      const outsideCash = await cashOutsideSessions(tx, cash);
      const counted = inMainCurrency(main, secondary, num(cash.secondaryRate));
      await tx.cashSession.update({
        where: { id: cash.id },
        data: {
          openKey: null,
          closedAt,
          closedById: session.userId,
          closedByName: cashier,
          countedMain: main,
          countedSecondary: secondary,
          countedTotal: counted,
          expectedTotal: totals.expected,
          difference: Math.round((counted - totals.expected) * 100) / 100,
          note: note || null,
          totals: { ...totals, outsideCash },
        },
      });
      return { closedAt, currency: cash.currency, secondaryCurrency: cash.secondaryCurrency, main, secondary };
    });

    if (result === "CLOSED") return fail("ALREADY_CLOSED", "Esa caja ya está cerrada", 409);
    if (result === "INVALID") return fail("NO_SECOND_CURRENCY", "El negocio no tiene segunda moneda");
    return json({ closed: result });
  }, ORDER_PAYMENT_CORS);
}

/** Cierres con sus cifras completas: solo para el administrador o el dueño. */
export async function loadCashReport(tenantId: string, where: Prisma.CashSessionWhereInput = {}, take = 30) {
  const [open, closed] = await Promise.all([
    openSession(tenantId),
    db.cashSession.findMany({
      where: { ...where, tenantId, closedAt: { not: null } },
      include: withMovements,
      orderBy: { closedAt: "desc" },
      take,
    }),
  ]);
  const live = open ? await db.$transaction((tx) => totalsFor(tx, open, new Date())) : null;

  return {
    open: open && live ? { ...toOpenView(open), totals: live } : null,
    closed: closed.map((s) => ({
      ...toOpenView(s),
      closedAt: s.closedAt as Date,
      closedByName: s.closedByName ?? "",
      countedMain: num(s.countedMain) ?? 0,
      countedSecondary: num(s.countedSecondary) ?? 0,
      countedTotal: num(s.countedTotal) ?? 0,
      expectedTotal: num(s.expectedTotal) ?? 0,
      difference: num(s.difference) ?? 0,
      note: s.note,
      totals: s.totals as unknown as CashTotals & { outsideCash: number },
    })),
  };
}

/** POST /api/tenant/cash/report — pide el código de administrador. */
export function handleCashReport(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await requireCashAccess();
    const parsed = pinSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("INVALID_PIN_FORMAT", "Código inválido");
    const admin = await checkAdminPin(session.tenantId, session.userId, parsed.data.pin);
    if (!admin.ok) return fail(admin.code, admin.error, admin.status);
    return json(await loadCashReport(session.tenantId));
  }, ORDER_PAYMENT_CORS);
}
