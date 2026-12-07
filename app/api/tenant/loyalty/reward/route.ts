import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { requireModuleEnabled } from "@/lib/modules";
import { authRoute } from "@/lib/api-route";

const schema = z.object({
  enabled: z.boolean(),
  name: z.string().trim().max(60),
  description: z.string().trim().max(200),
  imageUrl: z.string().url().max(500).nullable(),
  stationId: z.string().max(60).nullable(),
});

// PUT /api/tenant/loyalty/reward — el producto que se entrega como premio. Vive
// aparte del menú, así que no puede aparecer en el menú público ni en los pedidos.
export const PUT = authRoute(async function PUT(req: NextRequest) {
  const session = await requirePermission("LOYALTY");
  // El código solo se puede canjear con Zertoo Orders.
  await requireModuleEnabled(session.tenantId, "ORDERS");

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || (parsed.data.enabled && !parsed.data.name)) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  const { enabled, name, description, imageUrl, stationId } = parsed.data;

  const station = stationId
    ? await db.preparationStation.findFirst({ where: { id: stationId, tenantId: session.tenantId }, select: { id: true } })
    : null;

  await db.tenant.update({
    where: { id: session.tenantId },
    data: {
      loyaltyRewardCodes: enabled,
      loyaltyRewardItem: name || null,
      loyaltyRewardDescription: description || null,
      loyaltyRewardImageUrl: imageUrl,
      loyaltyRewardStationId: station?.id ?? null,
    },
  });

  return NextResponse.json({ ok: true });
});
