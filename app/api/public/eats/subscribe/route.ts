import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

// POST /api/public/eats/subscribe
//
// Endpoint público (sin autenticación) que usa la app móvil: guarda el
// contacto de la cuenta y el interruptor de avisos de promos y specials.
// Todos los campos de contacto son opcionales a propósito (ver el modelo
// Subscriber): se pueden activar solo las notificaciones sin dejar
// nombre ni correo, y viceversa.
const bodySchema = z
  .object({
    name: z.string().trim().max(120).optional(),
    email: z.string().trim().email().max(200).optional().or(z.literal("")),
    phone: z.string().trim().max(40).optional(),
    // Token de Expo Push (ExponentPushToken[...]) — se genera en el
    // dispositivo al pedir permiso de notificaciones.
    pushToken: z.string().trim().min(1).optional(),
    notificationsEnabled: z.boolean().optional(),
    lang: z.enum(["es", "en"]).optional(),
  })
  .refine((data) => data.name || data.email || data.phone || data.pushToken, {
    message: "Falta al menos un dato de contacto o el token de notificaciones.",
  });

export async function POST(req: NextRequest) {
  const parsed = bodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }

  const { name, phone, pushToken, notificationsEnabled, lang } = parsed.data;
  const email = parsed.data.email?.toLowerCase();
  const data = {
    ...(name !== undefined ? { name } : {}),
    ...(email ? { email } : {}),
    ...(phone !== undefined ? { phone } : {}),
    ...(notificationsEnabled !== undefined ? { notificationsEnabled } : {}),
    ...(lang ? { lang } : {}),
  };

  const subscriber = pushToken
    ? await saveByToken(pushToken, email, data)
    : email
      ? await db.subscriber.upsert({
          where: { email },
          create: { email, ...data },
          update: data,
        })
      : await db.subscriber.create({ data });

  return NextResponse.json({ id: subscriber.id });
}

// El correo y el token de push son únicos y pueden estar en registros
// distintos: la app registra el correo al verificar la cuenta (sin token)
// y manda el token recién al prender los avisos. Si el correo ya tiene
// registro, el token se muda a ese registro.
function saveByToken(pushToken: string, email: string | undefined, data: Prisma.SubscriberUpdateInput) {
  const fields = data as Prisma.SubscriberCreateInput;
  return db.$transaction(async (tx) => {
    const byEmail = email ? await tx.subscriber.findUnique({ where: { email } }) : null;
    if (!byEmail) {
      return tx.subscriber.upsert({ where: { pushToken }, create: { ...fields, pushToken }, update: data });
    }
    const others = { pushToken, id: { not: byEmail.id } };
    // Un registro que solo tenía el token sobra; si es de otro correo, pierde el token.
    await tx.subscriber.deleteMany({ where: { ...others, email: null } });
    await tx.subscriber.updateMany({ where: others, data: { pushToken: null, notificationsEnabled: false } });
    return tx.subscriber.update({ where: { id: byEmail.id }, data: { ...data, pushToken } });
  });
}
