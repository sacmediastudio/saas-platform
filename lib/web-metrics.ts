import { db } from "./db";
import { eatsCategoryLabel } from "./eats-categories";

export type MetricsRange = "today" | "7d" | "30d";

export const RANGE_LABELS: Record<MetricsRange, string> = {
  today: "Hoy",
  "7d": "Últimos 7 días",
  "30d": "Últimos 30 días",
};

// Aruba no usa horario de verano: siempre UTC-4. Los días se cuentan en hora
// de Aruba, para que "hoy" empiece a medianoche allá y no a las 8 pm.
const ARUBA_TZ = "America/Aruba";
const ARUBA_OFFSET_MS = 4 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function parseRange(value: string | undefined): MetricsRange {
  return value === "today" || value === "30d" ? value : "7d";
}

// Inicio del período (medianoche de Aruba, expresada en UTC).
export function rangeStart(range: MetricsRange, now = new Date()): Date {
  const startOfToday = Math.floor((now.getTime() - ARUBA_OFFSET_MS) / DAY_MS) * DAY_MS + ARUBA_OFFSET_MS;
  const days = range === "today" ? 0 : range === "7d" ? 6 : 29;
  return new Date(startOfToday - days * DAY_MS);
}

export interface WebMetrics {
  range: MetricsRange;
  since: Date;
  visitors: number; // personas distintas (cualquier evento)
  visits: number; // entradas a la web
  businessViews: number; // fichas de restaurante abiertas
  categoryClicks: number; // categorías elegidas
  daily: { day: string; visits: number; visitors: number }[];
  businesses: { slug: string; name: string; views: number; visitors: number }[];
  categories: { category: string; label: string; count: number; visitors: number }[];
}

export async function getWebMetrics(range: MetricsRange): Promise<WebMetrics> {
  const since = rangeStart(range);

  const [totals, daily, businessRows, categoryRows] = await Promise.all([
    db.$queryRaw<{ visitors: number; visits: number; business: number; category: number }[]>`
      SELECT COUNT(DISTINCT "visitorId")::int AS visitors,
             COUNT(*) FILTER (WHERE kind = 'VISIT')::int AS visits,
             COUNT(*) FILTER (WHERE kind = 'BUSINESS')::int AS business,
             COUNT(*) FILTER (WHERE kind = 'CATEGORY')::int AS category
      FROM web_events WHERE "createdAt" >= ${since}`,
    db.$queryRaw<{ day: string; visits: number; visitors: number }[]>`
      SELECT to_char(("createdAt" AT TIME ZONE ${ARUBA_TZ})::date, 'YYYY-MM-DD') AS day,
             COUNT(*) FILTER (WHERE kind = 'VISIT')::int AS visits,
             COUNT(DISTINCT "visitorId")::int AS visitors
      FROM web_events WHERE "createdAt" >= ${since}
      GROUP BY 1 ORDER BY 1`,
    db.$queryRaw<{ slug: string; views: number; visitors: number }[]>`
      SELECT "tenantSlug" AS slug, COUNT(*)::int AS views, COUNT(DISTINCT "visitorId")::int AS visitors
      FROM web_events WHERE kind = 'BUSINESS' AND "tenantSlug" IS NOT NULL AND "createdAt" >= ${since}
      GROUP BY 1 ORDER BY views DESC, visitors DESC LIMIT 15`,
    db.$queryRaw<{ category: string; count: number; visitors: number }[]>`
      SELECT category, COUNT(*)::int AS count, COUNT(DISTINCT "visitorId")::int AS visitors
      FROM web_events WHERE kind = 'CATEGORY' AND category IS NOT NULL AND "createdAt" >= ${since}
      GROUP BY 1 ORDER BY count DESC, visitors DESC LIMIT 15`,
  ]);

  const tenants = businessRows.length
    ? await db.tenant.findMany({ where: { slug: { in: businessRows.map((r) => r.slug) } }, select: { slug: true, name: true } })
    : [];
  const names = new Map(tenants.map((t) => [t.slug, t.name]));

  const t = totals[0] ?? { visitors: 0, visits: 0, business: 0, category: 0 };
  return {
    range,
    since,
    visitors: t.visitors,
    visits: t.visits,
    businessViews: t.business,
    categoryClicks: t.category,
    daily,
    businesses: businessRows.map((r) => ({ ...r, name: names.get(r.slug) ?? r.slug })),
    categories: categoryRows.map((r) => ({ ...r, label: eatsCategoryLabel(r.category, "es") ?? r.category })),
  };
}
