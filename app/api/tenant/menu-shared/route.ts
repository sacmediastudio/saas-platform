import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";

// POST /api/tenant/menu-shared — se llama al copiar el link del menú o
// abrir su QR desde el panel. Solo guarda la primera vez.
export async function POST() {
  const session = await requirePermission("MENU");
  await db.tenant.updateMany({
    where: { id: session.tenantId, menuSharedAt: null },
    data: { menuSharedAt: new Date() },
  });
  return NextResponse.json({ ok: true });
}
