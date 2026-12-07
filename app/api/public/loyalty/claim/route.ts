import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { findClaim, redeemClaim } from "@/lib/loyalty-claim";
import { sendReward } from "@/lib/loyalty-reward";
import { upsertCustomer } from "@/lib/customers";
import { notifyPassUpdated } from "@/lib/apple-push";
import { upsertLoyaltyObject, isGoogleWalletConfigured } from "@/lib/google-wallet";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

// Holgado: en el restaurante todos los clientes salen por el mismo Wi-Fi. Los
// códigos no se pueden adivinar; esto solo frena abusos.
function limited(req: NextRequest) {
  const { allowed } = rateLimit(`loyalty-claim:${getClientIp(req)}`, 200, 15 * 60_000);
  return allowed ? null : NextResponse.json({ error: "too_many_attempts" }, { status: 429 });
}

// GET /api/public/loyalty/claim?code=X[&cardId=Y] — estado del código del
// recibo. Abrir el enlace no gasta nada: el sello se suma solo con POST.
export async function GET(req: NextRequest) {
  const blocked = limited(req);
  if (blocked) return blocked;
  const { searchParams } = new URL(req.url);
  const { status, claim } = await findClaim(searchParams.get("code") ?? "");
  if (!claim) return NextResponse.json({ status }, { status: 404 });

  const cardId = searchParams.get("cardId");
  const card = cardId ? await db.loyaltyCard.findFirst({ where: { id: cardId, tenantId: claim.tenantId } }) : null;
  return NextResponse.json({
    status,
    businessName: claim.tenant.name,
    logoUrl: claim.tenant.logoUrl,
    visitsNeeded: claim.tenant.loyaltyVisitsNeeded,
    reward: claim.tenant.loyaltyReward,
    card: card
      ? { cardId: card.id, customerName: card.customerName, stamps: card.stamps, consented: Boolean(card.marketingConsentAt) }
      : null,
  });
}

const schema = z.union([
  z.object({ code: z.string().max(40), cardId: z.string().max(60), consent: z.boolean().optional(), lang: z.string().max(5).optional() }),
  z.object({
    code: z.string().max(40),
    name: z.string().trim().min(1).max(80),
    email: z.string().trim().email().max(120),
    consent: z.boolean().optional(),
    lang: z.string().max(5).optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const blocked = limited(req);
  if (blocked) return blocked;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "missing_data" }, { status: 400 });
  const body = parsed.data;

  const { status, claim } = await findClaim(body.code);
  if (!claim || status !== "ok") return NextResponse.json({ error: status }, { status: claim ? 409 : 404 });

  const result = await redeemClaim({
    claimId: claim.id,
    tenantId: claim.tenantId,
    visitAt: claim.visitAt,
    who: "cardId" in body ? { cardId: body.cardId } : { name: body.name, email: body.email.toLowerCase() },
    consent: Boolean(body.consent),
    language: body.lang ?? "es",
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: result.reason === "card_not_found" ? 404 : 409 });
  }

  const { card, rewardId } = result;
  if (rewardId) void sendReward(rewardId);
  await upsertCustomer({ tenantId: claim.tenantId, email: card.customerEmail, name: card.customerName, source: "order" }).catch(
    (err) => console.error("No se pudo registrar el cliente:", err)
  );
  notifyPassUpdated(card.id).catch((err) => console.error("No se pudo avisar a Apple Wallet:", err));
  if (isGoogleWalletConfigured()) {
    upsertLoyaltyObject({ id: card.id, customerName: card.customerName, stamps: card.stamps }, claim.tenant).catch((err) =>
      console.error("No se pudo actualizar el objeto de Google Wallet:", err)
    );
  }

  return NextResponse.json({
    cardId: card.id,
    stamps: card.stamps,
    justEarned: Boolean(rewardId) || card.stamps >= claim.tenant.loyaltyVisitsNeeded,
    rewardSent: Boolean(rewardId),
  });
}
