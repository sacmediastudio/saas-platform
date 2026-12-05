import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { rateLimit, getClientIp } from "@/lib/rate-limit";
import { EXPO_TOKEN_RE } from "@/lib/expo-push";
import { verifiedEatsEmail } from "@/lib/follows";

const schema = z.object({
  deviceId: z.string().min(8).max(100),
  pushToken: z.string().regex(EXPO_TOKEN_RE).optional(),
  email: z.string().max(200).optional(),
  accessToken: z.string().max(200).optional(),
  muted: z.boolean().optional(),
  lang: z.enum(["es", "en"]).optional(),
});

// POST /api/public/eats/follows/sync — actualiza de una vez los "me
// gusta" de un dispositivo: token de push nuevo, correo al iniciar
// sesión, idioma, o silenciar los avisos desde el perfil.
export async function POST(req: NextRequest) {
  const { allowed } = rateLimit(`restaurant-follow-sync:${getClientIp(req)}`, 60, 10 * 60_000);
  if (!allowed) return NextResponse.json({ error: "Demasiados intentos." }, { status: 429 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  const { deviceId, pushToken, muted, lang } = parsed.data;
  const email = await verifiedEatsEmail(parsed.data.email, parsed.data.accessToken);

  const data = {
    ...(pushToken ? { pushToken } : {}),
    ...(email ? { email } : {}),
    ...(muted !== undefined ? { muted } : {}),
    ...(lang ? { lang } : {}),
  };
  if (Object.keys(data).length === 0) return NextResponse.json({ updated: 0 });

  const { count } = await db.restaurantFollow.updateMany({ where: { deviceId }, data });
  // Al reinstalar la app cambia el deviceId: los "me gusta" viejos con el mismo token sobran.
  if (pushToken && count > 0) await db.restaurantFollow.deleteMany({ where: { pushToken, deviceId: { not: deviceId } } });

  return NextResponse.json({ updated: count });
}
