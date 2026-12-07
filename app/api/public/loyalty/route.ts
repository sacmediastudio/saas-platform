import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { pendingRewards } from "@/lib/loyalty-reward";

// GET /api/public/loyalty?slug=X&email=Y — el cliente consulta sus
// propios sellos, sin necesidad de cuenta ni contraseña. Solo devuelve
// el conteo, nada más del negocio.
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug");
  const email = searchParams.get("email");
  if (!slug || !email) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });

  const tenant = await db.tenant.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      logoUrl: true,
      loyaltyEnabled: true,
      loyaltyVisitsNeeded: true,
      loyaltyReward: true,
    },
  });
  if (!tenant || !tenant.loyaltyEnabled) {
    return NextResponse.json({ error: "No disponible" }, { status: 404 });
  }

  const card = await db.loyaltyCard.findUnique({
    where: { tenantId_customerEmail: { tenantId: tenant.id, customerEmail: email.toLowerCase().trim() } },
    select: { id: true, stamps: true },
  });

  return NextResponse.json({
    cardId: card?.id ?? null,
    businessName: tenant.name,
    logoUrl: tenant.logoUrl,
    stamps: card?.stamps ?? 0,
    visitsNeeded: tenant.loyaltyVisitsNeeded,
    reward: tenant.loyaltyReward,
    // Premios ganados y sin usar. Sin el código: ese solo va por correo.
    pendingRewards: card ? (await pendingRewards(card.id)).map(({ name, expiresAt }) => ({ name, expiresAt })) : [],
  });
}
