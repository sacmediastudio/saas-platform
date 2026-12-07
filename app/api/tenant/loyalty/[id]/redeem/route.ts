import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { authRoute } from "@/lib/api-route";

// POST /api/tenant/loyalty/[id]/redeem — el negocio marca que el
// cliente ya reclamó su premio en persona: resetea los sellos a 0 (le
// deja el sobrante si tenía más de los necesarios, en vez de perderlos)
// y suma uno a su historial de premios canjeados.
export const POST = authRoute(async function POST(_req: Request, { params }: { params: { id: string } }) {
  const session = await requirePermission("LOYALTY");

  const card = await db.loyaltyCard.findFirst({ where: { id: params.id, tenantId: session.tenantId } });
  if (!card) return NextResponse.json({ error: "No encontrada" }, { status: 404 });

  const tenant = await db.tenant.findUnique({
    where: { id: session.tenantId },
    select: { loyaltyVisitsNeeded: true },
  });
  const visitsNeeded = tenant?.loyaltyVisitsNeeded ?? 6;

  const updated = await db.loyaltyCard.update({
    where: { id: params.id },
    data: {
      stamps: Math.max(0, card.stamps - visitsNeeded),
      rewardsRedeemed: { increment: 1 },
      visits: { create: { tenantId: session.tenantId, type: "REDEEM", source: "dashboard" } },
    },
  });

  return NextResponse.json({ card: updated });
});
