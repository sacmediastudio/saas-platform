import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { authRoute } from "@/lib/api-route";
import { notifyFollowersInBackground } from "@/lib/follows";

const updateSchema = z.object({
  kind: z.enum(["PROMO", "SPECIAL"]).optional(),
  title: z.string().min(1).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  imageUrl: z.string().url().nullable().optional(),
  active: z.boolean().optional(),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
});

async function findOwned(tenantId: string, id: string) {
  return db.promotion.findFirst({ where: { id, tenantId } });
}

export const PATCH = authRoute(async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requirePermission("PROMOTIONS");
  const existing = await findOwned(session.tenantId, params.id);
  if (!existing) return NextResponse.json({ error: "No encontrada" }, { status: 404 });

  const parsed = updateSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }

  const { startsAt, endsAt, ...rest } = parsed.data;
  const promotion = await db.promotion.update({
    where: { id: params.id },
    data: {
      ...rest,
      ...(startsAt !== undefined ? { startsAt: startsAt ? new Date(startsAt) : null } : {}),
      ...(endsAt !== undefined ? { endsAt: endsAt ? new Date(endsAt) : null } : {}),
    },
  });
  // Solo al prenderla; editar el texto de una promo activa no vuelve a avisar.
  if (!existing.active && promotion.active) notifyFollowersInBackground(promotion.id);
  return NextResponse.json({ promotion });
});

export const DELETE = authRoute(async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await requirePermission("PROMOTIONS");
  const existing = await findOwned(session.tenantId, params.id);
  if (!existing) return NextResponse.json({ error: "No encontrada" }, { status: 404 });

  await db.promotion.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
});
