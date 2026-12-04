import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireOwner } from "@/lib/auth";
import { authRoute } from "@/lib/api-route";

const schema = z.object({ hidden: z.boolean() });

// PUT /api/tenant/setup-checklist — el dueño oculta o vuelve a mostrar
// "Primeros pasos" en Inicio.
export const PUT = authRoute(async function PUT(req: NextRequest) {
  const session = await requireOwner();
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  await db.tenant.update({
    where: { id: session.tenantId },
    data: { setupHiddenAt: parsed.data.hidden ? new Date() : null },
  });
  return NextResponse.json({ ok: true });
});
