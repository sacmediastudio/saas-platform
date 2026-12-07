import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { pendingRewards, sendReward } from "@/lib/loyalty-reward";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

const schema = z.object({ slug: z.string().max(100), email: z.string().trim().email().max(120) });

// POST /api/public/loyalty/reward-resend — vuelve a enviar el código al correo
// de la tarjeta. El código nunca se muestra en pantalla: así quien conozca un
// correo ajeno no puede quedarse con el premio.
export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "missing_data" }, { status: 400 });
  const { slug, email } = parsed.data;

  if (!rateLimit(`reward-resend:${getClientIp(req)}`, 20, 15 * 60_000).allowed) {
    return NextResponse.json({ error: "too_many_attempts" }, { status: 429 });
  }

  const card = await db.loyaltyCard.findFirst({
    where: { customerEmail: email.toLowerCase(), tenant: { slug, suspended: false } },
    select: { id: true },
  });
  // Pocos envíos por tarjeta, para que no sirva para llenarle el correo a nadie.
  if (card && rateLimit(`reward-resend-card:${card.id}`, 3, 60 * 60_000).allowed) {
    for (const reward of await pendingRewards(card.id)) await sendReward(reward.id);
  }
  return NextResponse.json({ ok: true });
}
