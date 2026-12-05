import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { rateLimit, getClientIp } from "@/lib/rate-limit";
import { EXPO_TOKEN_RE } from "@/lib/expo-push";
import { verifiedEatsEmail } from "@/lib/follows";

const schema = z.object({
  deviceId: z.string().min(8).max(100),
  following: z.boolean(),
  pushToken: z.string().regex(EXPO_TOKEN_RE).optional(),
  email: z.string().max(200).optional(),
  accessToken: z.string().max(200).optional(),
  lang: z.enum(["es", "en"]).optional(),
});

// POST /api/public/eats/[slug]/follow — da o quita el "me gusta" a un
// restaurante. `following` es el estado final (repetir la llamada no
// cambia nada). La respuesta dice por qué vías le pueden llegar avisos.
export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  const { allowed } = rateLimit(`restaurant-follow:${getClientIp(req)}`, 60, 10 * 60_000);
  if (!allowed) return NextResponse.json({ error: "Demasiados intentos." }, { status: 429 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  const { deviceId, following, pushToken, lang } = parsed.data;

  const tenant = await db.tenant.findUnique({ where: { slug: params.slug }, select: { id: true, nowEnabled: true } });
  if (!tenant) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const key = { tenantId_deviceId: { tenantId: tenant.id, deviceId } };

  // Quitar el "me gusta" siempre se puede, aunque el negocio ya no esté en el directorio.
  if (!following) {
    await db.restaurantFollow.deleteMany({ where: { tenantId: tenant.id, deviceId } });
    return NextResponse.json({ following: false, push: false, email: false });
  }
  if (!tenant.nowEnabled) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const email = await verifiedEatsEmail(parsed.data.email, parsed.data.accessToken);
  const data = {
    ...(pushToken ? { pushToken } : {}),
    ...(email ? { email } : {}),
    ...(lang ? { lang } : {}),
    // Volver a dar "me gusta" es pedir los avisos otra vez.
    muted: false,
    emailOptOut: false,
  };
  const follow = await db.restaurantFollow.upsert({ where: key, create: { tenantId: tenant.id, deviceId, ...data }, update: data });
  if (pushToken) await db.restaurantFollow.deleteMany({ where: { pushToken, deviceId: { not: deviceId } } });

  return NextResponse.json({ following: true, push: Boolean(follow.pushToken), email: Boolean(follow.email) });
}
