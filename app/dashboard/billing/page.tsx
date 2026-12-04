import { redirect } from "next/navigation";
import { requireTenant } from "@/lib/auth";
import { db } from "@/lib/db";
import { getBillableModules, getEnabledModules, MODULE_ORDER } from "@/lib/modules";
import { ensureTrialEndsAt, getBillingStatus } from "@/lib/billing-status";
import { getOrdersLock } from "@/lib/orders-lock";
import BillingView from "./billing-view";

export default async function BillingPage({ searchParams }: { searchParams: { checkout?: string } }) {
  const session = await requireTenant();

  const [tenant, subscription, user] = await Promise.all([
    db.tenant.findUnique({ where: { id: session.tenantId } }),
    db.subscription.findUnique({ where: { tenantId: session.tenantId }, include: { items: true } }),
    db.user.findUnique({ where: { id: session.userId }, select: { permissions: true } }),
  ]);
  if (!tenant) redirect("/login");

  const trialEndsAt = await ensureTrialEndsAt(db, tenant);
  const status = getBillingStatus({ trialEndsAt }, subscription);
  // Si alguna vez tuvo una suscripción pero ya la canceló, el ID queda
  // guardado igual: por eso hay que mirar también el estado.
  const subscribed = Boolean(subscription?.stripeSubscriptionId) && subscription?.status !== "canceled";

  const can = (permission: "BILLING" | "SETTINGS") =>
    session.role === "OWNER" || Boolean(user?.permissions.includes(permission));

  const enabled = getEnabledModules(tenant);
  const billable = getBillableModules(enabled);
  const billed = subscription?.items.map((i) => i.module) ?? [];
  const currentPeriodEnd = subscription?.currentPeriodEnd ?? null;

  const ordersLock = getOrdersLock({
    hasMenu: enabled.includes("RESTAURANT"),
    eatsActive: tenant.nowEnabled,
    canEditSettings: can("SETTINGS"),
    trialExpired: status === "trial_expired",
  });

  return (
    <BillingView
      // Una suscripción que en Stripe está en prueba no está vencida,
      // aunque la prueba gratis de la app ya haya terminado.
      state={subscribed && subscription?.status === "trialing" ? "stripe_trial" : status}
      subscribed={subscribed}
      trialEndsAt={trialEndsAt.toISOString()}
      currentPeriodEnd={currentPeriodEnd?.toISOString() ?? null}
      periodEnded={Boolean(currentPeriodEnd && currentPeriodEnd.getTime() < Date.now())}
      // Lo que se cobra, más lo que Stripe ya esté cobrando.
      modules={MODULE_ORDER.filter((m) => enabled.includes(m) && (billable.includes(m) || billed.includes(m)))}
      hasOrders={enabled.includes("ORDERS")}
      groupDiscount={tenant.groupDiscount}
      ordersLock={ordersLock}
      canBill={can("BILLING")}
      checkout={searchParams.checkout ?? null}
    />
  );
}
