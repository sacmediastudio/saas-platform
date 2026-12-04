import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { invalidLink, linkProblem } from "@/lib/smartlink-links";
import { authRoute } from "@/lib/api-route";

const updateSchema = z.object({
  label: z.string().trim().min(1).optional(),
  // "Guardar contacto" no usa valor y lo manda vacío.
  value: z.string().trim().optional(),
});

async function findOwned(tenantId: string, id: string) {
  return db.smartLinkItem.findFirst({ where: { id, tenantId } });
}

export const PATCH = authRoute(async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requirePermission("SMARTLINK");
  const existing = await findOwned(session.tenantId, params.id);
  if (!existing) return NextResponse.json({ error: "Link no encontrado" }, { status: 404 });

  const parsed = updateSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { value } = parsed.data;
  if (value !== undefined) {
    const problem = linkProblem(existing.type, value);
    if (problem) return NextResponse.json(invalidLink(problem), { status: 400 });
  }

  const item = await db.smartLinkItem.update({ where: { id: params.id }, data: parsed.data });
  return NextResponse.json({ item });
});

export const DELETE = authRoute(async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requirePermission("SMARTLINK");
  const existing = await findOwned(session.tenantId, params.id);
  if (!existing) return NextResponse.json({ error: "Link no encontrado" }, { status: 404 });

  await db.smartLinkItem.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
});
