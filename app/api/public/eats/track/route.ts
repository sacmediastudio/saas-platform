import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { EATS_CATEGORY_LABELS } from "@/lib/eats-categories";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// POST /api/public/eats/track
//
// Endpoint público (sin autenticación) que usa la versión web de Zertoo Eats
// para registrar visitas anónimas (ver el modelo WebEvent). Es "dispara y
// olvida": siempre responde 204, incluso cuando descarta el evento, para que
// la web nunca se entere ni se rompa por esto. No guarda IP ni navegador.
const bodySchema = z.object({
  kind: z.enum(["VISIT", "BUSINESS", "CATEGORY"]),
  // Identificador aleatorio que genera el navegador (UUID o parecido).
  visitorId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  slug: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().min(1).max(40).optional(),
  lang: z.enum(["es", "en"]).optional(),
});

// Robots, vistas previas de enlaces y monitores no son personas.
const BOT_RE = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|monitor|facebookexternalhit|whatsapp|curl|wget/i;

// Un mismo visitante cuenta una sola vez la misma cosa dentro de esta ventana
// (refrescar la página o abrir el mismo restaurante dos veces no infla nada).
const DEDUPE_MS = 30 * 60_000;

const done = () => new NextResponse(null, { status: 204 });

export async function POST(req: NextRequest) {
  try {
    if (BOT_RE.test(req.headers.get("user-agent") ?? "")) return done();
    if (!rateLimit(`track-ip:${getClientIp(req)}`, 600, 60_000).allowed) return done();

    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return done();
    const { kind, visitorId, slug, category, lang } = parsed.data;
    if (!rateLimit(`track-visitor:${visitorId}`, 30, 60_000).allowed) return done();

    let tenantSlug: string | null = null;
    let cat: string | null = null;
    if (kind === "BUSINESS") {
      if (!slug) return done();
      // Solo restaurantes que de verdad aparecen en Zertoo Eats.
      const tenant = await db.tenant.findFirst({ where: { slug, nowEnabled: true }, select: { slug: true } });
      if (!tenant) return done();
      tenantSlug = tenant.slug;
    } else if (kind === "CATEGORY") {
      if (!category || !(category in EATS_CATEGORY_LABELS.es)) return done();
      cat = category;
    }

    const recent = await db.webEvent.findFirst({
      where: {
        visitorId,
        kind,
        tenantSlug,
        category: cat,
        createdAt: { gte: new Date(Date.now() - DEDUPE_MS) },
      },
      select: { id: true },
    });
    if (recent) return done();

    await db.webEvent.create({ data: { kind, visitorId, tenantSlug, category: cat, lang: lang ?? null } });
  } catch (err) {
    // Una métrica caída nunca debe afectar a la web.
    console.error("No se pudo registrar el evento web:", err);
  }
  return done();
}
