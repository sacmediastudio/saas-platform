import { NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "./auth";
import { requireModuleEnabled } from "./modules";
import { withAuthErrors } from "./api-route";
import { ORDER_PAYMENT_CORS, orderJson as json } from "./order-payments";
import { checkReward, redeemReward, type RewardProblem } from "./loyalty-reward";

// Los errores devuelven 400/404/409 (nunca 401, que en la app cierra la sesión)
// con un `code` estable para mostrarlos en el idioma del equipo.
const PROBLEMS: Record<RewardProblem, { status: number; error: string }> = {
  NOT_FOUND: { status: 404, error: "No existe un premio con ese código." },
  USED: { status: 409, error: "Ese código ya se usó." },
  EXPIRED: { status: 409, error: "Ese código está vencido." },
  ORDER_CLOSED: { status: 409, error: "Esa cuenta ya no está abierta." },
};
const problem = (code: RewardProblem) => json({ error: PROBLEMS[code].error, code }, PROBLEMS[code].status);

const code = z.string().trim().min(4).max(20);
const checkSchema = z.object({ code });
const redeemSchema = z.object({ code, orderId: z.string().max(60).optional() });

async function cashier() {
  const session = await requirePermission("ORDERS");
  await requireModuleEnabled(session.tenantId, "ORDERS");
  return session;
}

export function handleRewardCheck(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await cashier();
    const parsed = checkSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return problem("NOT_FOUND");
    const result = await checkReward(session.tenantId, parsed.data.code);
    return result.ok ? json({ reward: result.reward }) : problem(result.problem);
  }, ORDER_PAYMENT_CORS);
}

export function handleRewardRedeem(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await cashier();
    const parsed = redeemSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return problem("NOT_FOUND");
    const result = await redeemReward({ tenantId: session.tenantId, userId: session.userId, ...parsed.data });
    return result.ok ? json({ order: result.order }) : problem(result.problem);
  }, ORDER_PAYMENT_CORS);
}
