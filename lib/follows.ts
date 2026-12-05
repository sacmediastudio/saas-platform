import { db } from "@/lib/db";
import { sendExpoPush } from "@/lib/expo-push";
import { sendPromoAlertEmails } from "@/lib/email";

// "Me gusta" a restaurantes en la app de Zertoo Eats y los avisos que
// reciben esas personas cuando el negocio activa una promo o un especial.

const DAY_MS = 24 * 60 * 60_000;
/** Cuántas promos distintas de un mismo negocio pueden avisar en 24 horas. */
export const ALERTS_PER_DAY = 3;

/** El correo solo cuenta si es el de una cuenta de Zertoo Eats con sesión válida. */
export async function verifiedEatsEmail(email?: string, accessToken?: string): Promise<string | null> {
  if (!email || !accessToken) return null;
  const normalized = email.toLowerCase().trim();
  const account = await db.loyaltyAccountVerification.findUnique({ where: { email: normalized } });
  if (!account?.verifiedAt || !account.accessToken || account.accessToken !== accessToken) return null;
  return normalized;
}

function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://zertoo.app").replace(/\/$/, "");
}

/**
 * Avisa a quienes le dieron "me gusta" al negocio de que esta promo quedó
 * activa. Push si el dispositivo tiene token; si no (o si Expo no lo
 * acepta), correo a quienes tienen cuenta. Una misma promo avisa como
 * máximo una vez cada 24 horas.
 */
export async function notifyFollowers(promotionId: string): Promise<{ push: number; email: number }> {
  const nothing = { push: 0, email: 0 };
  const promo = await db.promotion.findUnique({
    where: { id: promotionId },
    include: { tenant: { select: { name: true, slug: true, nowEnabled: true } } },
  });
  const now = new Date();
  if (!promo || !promo.active || !promo.tenant.nowEnabled) return nothing;
  if ((promo.startsAt && promo.startsAt > now) || (promo.endsAt && promo.endsAt < now)) return nothing;

  const follows = await db.restaurantFollow.findMany({ where: { tenantId: promo.tenantId, muted: false } });
  if (follows.length === 0) return nothing;

  const since = new Date(now.getTime() - DAY_MS);
  const recent = await db.promotion.count({ where: { tenantId: promo.tenantId, followersNotifiedAt: { gte: since } } });
  if (recent >= ALERTS_PER_DAY) return nothing;

  // Se reserva el envío antes de mandarlo: dos activaciones a la vez no duplican avisos.
  const claimed = await db.promotion.updateMany({
    where: { id: promo.id, OR: [{ followersNotifiedAt: null }, { followersNotifiedAt: { lt: since } }] },
    data: { followersNotifiedAt: now },
  });
  if (claimed.count === 0) return nothing;

  const special = promo.kind === "SPECIAL";
  const headline = (lang: string) =>
    lang === "en"
      ? `${special ? "New special" : "New promo"}: ${promo.title}`
      : `${special ? "Nuevo especial" : "Nueva promo"}: ${promo.title}`;

  const byToken = new Map(follows.filter((f) => f.pushToken).map((f) => [f.pushToken!, f]));
  const { accepted, gone } = await sendExpoPush(
    Array.from(byToken.values(), (f) => ({
      to: f.pushToken!,
      title: promo.tenant.name,
      body: headline(f.lang),
      data: { slug: promo.tenant.slug },
    }))
  );
  if (gone.length) await db.restaurantFollow.updateMany({ where: { pushToken: { in: gone } }, data: { pushToken: null } });

  // Quien ya recibió el push en alguno de sus dispositivos no recibe además el correo.
  const reached = new Set(follows.filter((f) => f.pushToken && accepted.has(f.pushToken)).map((f) => f.email));
  const byEmail = new Map(
    follows.filter((f) => f.email && !f.emailOptOut && !reached.has(f.email)).map((f) => [f.email!, f])
  );
  const emails = await sendPromoAlertEmails(
    Array.from(byEmail.values(), (f) => ({
      to: f.email!,
      lang: f.lang,
      businessName: promo.tenant.name,
      headline: headline(f.lang),
      title: promo.title,
      special,
      description: promo.description,
      imageUrl: promo.imageUrl,
      businessUrl: `https://zertooeats.com/${promo.tenant.slug}`,
      unsubscribeUrl: `${siteUrl()}/unsubscribe/promos?t=${f.unsubToken}&lang=${f.lang === "en" ? "en" : "es"}`,
    }))
  );

  return { push: accepted.size, email: emails };
}

/** Igual que notifyFollowers, sin hacer esperar a quien guarda la promo. */
export function notifyFollowersInBackground(promotionId: string) {
  void notifyFollowers(promotionId).catch((err) => console.error("No se pudo avisar a los seguidores:", err));
}
