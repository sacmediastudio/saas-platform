import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// Misma razón que /api/public/eats/popup: la base solo es alcanzable en
// tiempo de ejecución, no durante `next build`.
export const dynamic = "force-dynamic";

// GET /api/public/eats/home-text
//
// Endpoint público con los textos editables del inicio de la app de Zertoo
// Eats (el saludo "¿Hambre? / Tenemos opciones."). Cada campo es null cuando
// el admin no lo ha personalizado: la app usa entonces su texto de fábrica.
// Se edita en /admin/home-text.
export async function GET() {
  const row = await db.appHomeText.findUnique({ where: { id: "home" } });
  return NextResponse.json({
    titleEs: row?.titleEs ?? null,
    subtitleEs: row?.subtitleEs ?? null,
    titleEn: row?.titleEn ?? null,
    subtitleEn: row?.subtitleEn ?? null,
  });
}
