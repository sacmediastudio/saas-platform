import { redirect } from "next/navigation";
import { requireTenant } from "@/lib/auth";
import { db } from "@/lib/db";
import { getViewsTrend, getTotalViews } from "@/lib/analytics";
import { getEnabledModules, moduleDashboardPath } from "@/lib/modules";
import HomeView from "./home-view";

// Con estas visitas damos por compartido el menú aunque nadie haya usado
// los botones del panel (negocios que ya lo tenían impreso antes de que
// existiera este paso). No alcanza con 1: puede ser el dueño mirando.
const VIEWS_THAT_COUNT_AS_SHARED = 10;

export default async function HomePage() {
  const session = await requireTenant();

  const tenant = await db.tenant.findUnique({ where: { id: session.tenantId } });
  if (!tenant) redirect("/login");
  const modules = getEnabledModules(tenant);
  if (!modules.includes("RESTAURANT")) redirect(moduleDashboardPath(modules[0]));

  const isOwner = session.role === "OWNER";
  const permissions = isOwner
    ? []
    : (await db.user.findUnique({ where: { id: session.userId }, select: { permissions: true } }))?.permissions ?? [];
  const canMenu = isOwner || permissions.includes("MENU");
  const canOrders = isOwner || permissions.includes("ORDERS");

  const [categoryCount, items, reviews, viewsTrend, totalViews, hoursCount] = await Promise.all([
    db.menuCategory.count({ where: { tenantId: tenant.id } }),
    db.menuItem.findMany({ where: { tenantId: tenant.id }, select: { status: true } }),
    db.review.findMany({ where: { tenantId: tenant.id, status: "PUBLISHED" }, select: { rating: true } }),
    getViewsTrend(tenant.id, "MENU"),
    getTotalViews(tenant.id, "MENU"),
    db.businessHours.count({ where: { tenantId: tenant.id } }),
  ]);

  const checklist = {
    category: categoryCount > 0,
    dish: items.length > 0,
    logo: Boolean(tenant.logoUrl),
    cover: Boolean(tenant.heroImageUrl),
    hours: hoursCount > 0,
    eats: tenant.nowEnabled,
    shared: Boolean(tenant.menuSharedAt) || totalViews >= VIEWS_THAT_COUNT_AS_SHARED,
  };

  return (
    <HomeView
      slug={tenant.slug}
      currency={tenant.currency}
      // La puesta a punto del negocio es cosa del dueño.
      checklist={isOwner ? checklist : null}
      checklistHidden={Boolean(tenant.setupHiddenAt)}
      ordersModule={modules.includes("ORDERS")}
      showOrderStats={tenant.orderingEnabled && canOrders}
      menuStats={
        canMenu
          ? {
              activeDishes: items.filter((i) => i.status !== "SOLD_OUT").length,
              totalViews,
              viewsLast7Days: viewsTrend.current,
              viewsChangePercent: viewsTrend.changePercent,
              avgRating: reviews.length > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : null,
            }
          : null
      }
    />
  );
}
