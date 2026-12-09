import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { withAuthErrors } from "@/lib/api-route";
import { homeTextSchema } from "@/lib/app-home-text";

// PUT /api/admin/home-text — guarda los textos del inicio de la app de Zertoo
// Eats (una sola fila). Los campos vacíos vuelven al texto de fábrica de la app.
export function PUT(req: NextRequest) {
  return withAuthErrors(async () => {
    await requireAdmin();
    const parsed = homeTextSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    const data = {
      titleEs: parsed.data.titleEs ?? null,
      subtitleEs: parsed.data.subtitleEs ?? null,
      titleEn: parsed.data.titleEn ?? null,
      subtitleEn: parsed.data.subtitleEn ?? null,
    };
    const row = await db.appHomeText.upsert({ where: { id: "home" }, create: { id: "home", ...data }, update: data });
    return NextResponse.json({ ok: true, updatedAt: row.updatedAt });
  });
}
