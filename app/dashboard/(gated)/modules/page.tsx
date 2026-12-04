import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { getEnabledModules } from "@/lib/modules";
import { getOrdersLock } from "@/lib/orders-lock";
import ModulesManager from "@/components/modules-manager";

export default async function ModulesPage() {
  const session = await requirePagePermission("MODULES");
  const tenant = await db.tenant.findUnique({ where: { id: session.tenantId } });
  if (!tenant) redirect("/login");

  const [pendingRequests, user, subscription] = await Promise.all([
    db.moduleActivationRequest.findMany({ where: { tenantId: session.tenantId, status: "pending" } }),
    db.user.findUnique({ where: { id: session.userId }, select: { permissions: true } }),
    db.subscription.findUnique({ where: { tenantId: session.tenantId } }),
  ]);

  const enabledModules = getEnabledModules(tenant);

  return (
    <ModulesManager
      initialEnabled={enabledModules}
      groupDiscount={tenant.groupDiscount}
      eatsActive={tenant.nowEnabled}
      // Solo con una suscripción vigente tiene sentido hablar del cobro.
      billed={Boolean(subscription?.stripeSubscriptionId) && subscription?.status !== "canceled"}
      initialPending={pendingRequests.map((r) => r.module) as any}
      ordersLock={getOrdersLock({
        hasMenu: enabledModules.includes("RESTAURANT"),
        eatsActive: tenant.nowEnabled,
        canEditSettings: session.role === "OWNER" || Boolean(user?.permissions.includes("SETTINGS")),
      })}
    />
  );
}
