import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { upsertCustomer } from "@/lib/customers";
import { issueRewardIfDue, sendReward } from "@/lib/loyalty-reward";
import { checkStampPin, stampNeedsPin } from "@/lib/loyalty-pin";
import { getClientIp } from "@/lib/rate-limit";
import { formatCurrency } from "@/lib/currency";
import { notifyPassUpdated } from "@/lib/apple-push";
import { upsertLoyaltyObject, isGoogleWalletConfigured } from "@/lib/google-wallet";

// GET /api/public/loyalty/tap?slug=X&cardId=Y — reconoce a un cliente
// que YA tiene el identificador guardado en su dispositivo (de una
// visita anterior), sin sumar nada todavía. Es el paso que arma la
// pantalla "¿Sos Ana? Confirmar sello" para que el empleado la vea
// antes de que se sume de verdad.
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug");
  const cardId = searchParams.get("cardId");
  if (!slug) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });

  const tenant = await db.tenant.findUnique({
    where: { slug },
    select: { id: true, name: true, logoUrl: true, walletLogoUrl: true, buttonColor: true, themeTextColor: true, loyaltyEnabled: true, loyaltyVisitsNeeded: true, loyaltyReward: true, loyaltyMinAmount: true, currency: true },
  });
  if (!tenant || !tenant.loyaltyEnabled) return NextResponse.json({ error: "No disponible" }, { status: 404 });

  const pinRequired = await stampNeedsPin(tenant.id);
  // Sin cardId (primera vez en este dispositivo) la pantalla solo necesita
  // saber si tiene que pedir el PIN.
  const minPurchase = tenant.loyaltyMinAmount > 0 ? formatCurrency(tenant.loyaltyMinAmount, tenant.currency) : null;
  if (!cardId) return NextResponse.json({ pinRequired, minPurchase });

  const card = await db.loyaltyCard.findUnique({ where: { id: cardId } });
  // El id guardado en el dispositivo puede pertenecer a OTRO negocio —
  // cualquiera con acceso a Zertoo Eats puede tener tarjetas de varios
  // negocios distintos guardadas, cada una en su propia clave.
  if (!card || card.tenantId !== tenant.id) return NextResponse.json({ error: "No encontrada" }, { status: 404 });

  return NextResponse.json({
    cardId: card.id,
    businessName: tenant.name,
    logoUrl: tenant.logoUrl,
    customerName: card.customerName,
    stamps: card.stamps,
    visitsNeeded: tenant.loyaltyVisitsNeeded,
    reward: tenant.loyaltyReward,
    pinRequired,
    minPurchase,
  });
}

// POST /api/public/loyalty/tap — suma el sello de verdad, recién
// cuando el empleado confirma en pantalla. 2 casos: con "cardId" (ya
// lo reconocíamos) o con "name"+"email" (primera vez, nunca tocó
// antes desde este dispositivo).
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body?.slug) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });

  const tenant = await db.tenant.findUnique({
    where: { slug: body.slug },
    select: { id: true, name: true, logoUrl: true, walletLogoUrl: true, buttonColor: true, themeTextColor: true, loyaltyEnabled: true, loyaltyVisitsNeeded: true, loyaltyReward: true },
  });
  if (!tenant || !tenant.loyaltyEnabled) return NextResponse.json({ error: "No disponible" }, { status: 404 });

  // Antes de crear o tocar cualquier tarjeta.
  if (await stampNeedsPin(tenant.id)) {
    const result = await checkStampPin(tenant.id, getClientIp(req), body.pin);
    if (result !== "ok") {
      return NextResponse.json({ error: result }, { status: result === "too_many_attempts" ? 429 : 403 });
    }
  }

  let card;
  let isNewRegistration = false;
  if (body.cardId) {
    card = await db.loyaltyCard.findUnique({ where: { id: body.cardId } });
    if (!card || card.tenantId !== tenant.id) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  } else {
    if (!body.name || !body.email) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
    const email = String(body.email).toLowerCase().trim();
    const existing = await db.loyaltyCard.findUnique({
      where: { tenantId_customerEmail: { tenantId: tenant.id, customerEmail: email } },
    });
    isNewRegistration = !existing;
    card =
      existing ??
      (await db.loyaltyCard.create({
        data: { tenantId: tenant.id, customerEmail: email, customerName: body.name },
      }));
    await upsertCustomer({ tenantId: tenant.id, email, name: body.name, source: "menuLead" });
  }

  // Como esta pantalla vive en una URL pública, sin esto alguien
  // podría intentar tocar "confirmar" varias veces seguidas sin
  // volver a visitar de verdad — un sello por tarjeta cada 20 horas,
  // sin usar límites de día calendario para no complicarse con husos
  // horarios cerca de la medianoche. No aplica en un registro nuevo:
  // no hay ninguna visita previa contra la cual comparar, y esta
  // primera vez tiene que sumar su sello sí o sí.
  if (!isNewRegistration) {
    const hoursSinceLastVisit = (Date.now() - card.lastVisitAt.getTime()) / (1000 * 60 * 60);
    if (hoursSinceLastVisit < 20) {
      return NextResponse.json({ error: "already_stamped_today" }, { status: 429 });
    }
  }

  // En una transacción: el sello, su registro y, si completa la tarjeta, el premio.
  const cardId = card.id;
  const { updated, rewardId } = await db.$transaction(async (tx) => {
    const stamped = await tx.loyaltyCard.update({
      where: { id: cardId },
      data: {
        stamps: { increment: 1 },
        lastVisitAt: new Date(),
        visits: { create: { tenantId: tenant.id, type: "STAMP", source: "tap" } },
      },
    });
    const issued = await issueRewardIfDue(tx, tenant.id, cardId, String(body.lang));
    return { updated: issued?.card ?? stamped, rewardId: issued?.rewardId };
  });
  if (rewardId) void sendReward(rewardId);

  // No bloquea la respuesta al cliente — si Apple tarda en responder
  // el push, no tiene sentido que el empleado se quede esperando en
  // pantalla por eso.
  notifyPassUpdated(updated.id).catch((err) => console.error("No se pudo avisar a Apple Wallet:", err));
  if (isGoogleWalletConfigured()) {
    upsertLoyaltyObject({ id: updated.id, customerName: updated.customerName, stamps: updated.stamps }, tenant).catch(
      (err) => console.error("No se pudo actualizar el objeto de Google Wallet:", err)
    );
  }

  return NextResponse.json({
    cardId: updated.id,
    businessName: tenant.name,
    logoUrl: tenant.logoUrl,
    customerName: updated.customerName,
    stamps: updated.stamps,
    visitsNeeded: tenant.loyaltyVisitsNeeded,
    reward: tenant.loyaltyReward,
    justEarned: Boolean(rewardId) || updated.stamps >= tenant.loyaltyVisitsNeeded,
    rewardSent: Boolean(rewardId),
  });
}
