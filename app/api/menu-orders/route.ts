import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { authRoute } from "@/lib/api-route";

// GET /api/menu-orders — pedidos del negocio autenticado, más recientes primero.
export const GET = authRoute(async function GET() {
  const session = await requirePermission("ORDERS");
  const orders = await db.menuOrder.findMany({
    // Las cuentas fusionadas quedaron en cero dentro de otra: no se listan.
    where: { tenantId: session.tenantId, mergedIntoId: null },
    include: { items: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return NextResponse.json({ orders });
});
