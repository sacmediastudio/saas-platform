import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

const schema = z.object({ token: z.string().min(10).max(100) });

// POST /api/public/eats/follows/unsubscribe — deja de mandar por correo
// los avisos de ese restaurante a ese correo. El token viaja en el enlace
// de cada aviso.
export async function POST(req: NextRequest) {
  const { allowed } = rateLimit(`restaurant-follow-unsub:${getClientIp(req)}`, 30, 10 * 60_000);
  if (!allowed) return NextResponse.json({ error: "Demasiados intentos." }, { status: 429 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });

  const follow = await db.restaurantFollow.findUnique({ where: { unsubToken: parsed.data.token } });
  if (!follow) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  await db.restaurantFollow.updateMany({
    where: { tenantId: follow.tenantId, ...(follow.email ? { email: follow.email } : { id: follow.id }) },
    data: { emailOptOut: true },
  });
  return NextResponse.json({ ok: true });
}
