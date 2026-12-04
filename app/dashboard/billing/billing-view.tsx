"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { modulePrice, type ModuleType } from "@/lib/modules";
import { formatCurrency } from "@/lib/currency";
import DashboardCard from "@/components/dashboard-card";
import OrdersActivation from "@/components/orders-activation";
import { Button, focusRing } from "@/components/button";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { useHydrated } from "@/lib/use-hydrated";
import { serverErrorText } from "@/lib/server-error-text";
import type { OrdersLock } from "@/lib/orders-lock";
import type { BillingStatus } from "@/lib/billing-status";
import PageHeader from "@/components/page-header";

type State = BillingStatus | "stripe_trial";
type Action = "checkout" | "portal";

// Cuántas veces se vuelve a consultar mientras llega el aviso de Stripe.
const CONFIRM_TRIES = 5;

export default function BillingView({
  state,
  subscribed,
  trialEndsAt,
  currentPeriodEnd,
  periodEnded,
  modules,
  hasOrders,
  groupDiscount,
  ordersLock,
  canBill,
  checkout,
}: {
  state: State;
  subscribed: boolean;
  trialEndsAt: string;
  currentPeriodEnd: string | null;
  periodEnded: boolean;
  modules: ModuleType[];
  hasOrders: boolean;
  groupDiscount: boolean;
  ordersLock: OrdersLock | null;
  canBill: boolean;
  checkout: string | null;
}) {
  const { t, lang } = useDashboardLang();
  const b = t.billing;
  const router = useRouter();
  const hydrated = useHydrated();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Si Stripe responde que la situación es otra, se ofrece el botón que corresponde.
  const [override, setOverride] = useState<Action | null>(null);
  const [ordersActivated, setOrdersActivated] = useState(false);
  const [tries, setTries] = useState(0);

  // Al volver de pagar, el aviso de Stripe puede tardar unos segundos.
  const confirming = checkout === "success" && !subscribed;
  const waiting = confirming && tries < CONFIRM_TRIES;

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      router.refresh();
      setTries((n) => n + 1);
    }, 3000);
    return () => clearTimeout(timer);
  }, [waiting, tries, router]);

  // Las fechas dependen de la zona horaria de quien mira: se escriben ya en el navegador.
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" });
  const withDate = (text: string, iso: string) => (hydrated ? text.replace("{date}", date(iso)) : " ");

  function explanation(): string {
    if (state === "trialing") return withDate(b.explainTrial, trialEndsAt);
    if (state === "trial_expired") return withDate(b.explainTrialExpired, trialEndsAt);
    if (state === "past_due") return b.explainPastDue;
    if (state === "stripe_trial") {
      return currentPeriodEnd ? withDate(b.explainStripeTrial, currentPeriodEnd) : b.explainStripeTrialNoDate;
    }
    if (state === "active") {
      return currentPeriodEnd ? withDate(b.explainActive, currentPeriodEnd) : b.explainActiveNoDate;
    }
    if (!currentPeriodEnd) return b.explainCanceled;
    return withDate(periodEnded ? b.explainCanceledPast : b.explainCanceledFuture, currentPeriodEnd);
  }

  const BADGES: Record<State, { label: string; className: string }> = {
    trialing: { label: b.statusTrialing, className: "bg-warning-50 text-warning-700" },
    stripe_trial: { label: b.statusTrialing, className: "bg-warning-50 text-warning-700" },
    trial_expired: { label: b.statusTrialExpired, className: "bg-danger-50 text-danger-700" },
    active: { label: b.statusActive, className: "bg-success-50 text-success-700" },
    past_due: { label: b.statusPastDue, className: "bg-danger-50 text-danger-700" },
    canceled: { label: b.statusCanceled, className: "bg-surface text-ink/70" },
  };

  const price = (amount: number) => `${formatCurrency(amount, "USD")}${b.perMonth}`;
  const total = modules.reduce((sum, m) => sum + modulePrice(m, groupDiscount), 0);

  // Mismos nombres que en el menú lateral.
  const moduleName = (m: ModuleType) =>
    ({ RESTAURANT: t.nav.menu, SMALL_BUSINESS: t.nav.bookings, ORDERS: t.nav.orders, SMARTLINK: t.nav.smartlink })[m];

  const action: Action | null = override ?? (subscribed ? "portal" : modules.length > 0 ? "checkout" : null);

  async function openStripe(kind: Action) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/billing/${kind}`, { method: "POST" });
      if (!res.ok) {
        const code = await res
          .clone()
          .json()
          .then((body) => body.code)
          .catch(() => null);
        if (code === "alreadySubscribed") setOverride("portal");
        if (code === "noSubscription") setOverride("checkout");
        setError(await serverErrorText(res, t.serverErrors, kind === "checkout" ? b.checkoutError : b.portalError));
        setLoading(false);
        return;
      }
      const body = await res.json();
      window.location.href = body.url;
    } catch {
      setError(b.genericError);
      setLoading(false);
    }
  }

  const banner =
    checkout === "cancelled"
      ? { text: b.checkoutCancelled, className: "bg-white border border-brand/10 text-ink/70" }
      : checkout === "success" && (state === "active" || state === "stripe_trial")
        ? { text: b.checkoutSuccess, className: "bg-success-50 text-success-700" }
        : confirming
          ? { text: waiting ? b.checkoutConfirming : b.checkoutPending, className: "bg-warning-50 text-warning-700" }
          : null;

  const showOrders = !hasOrders && canBill && !waiting;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={b.title} subtitle={b.subtitle} />

      {banner && (
        <p role="status" className={`text-sm rounded-lg px-3 py-2.5 ${banner.className}`}>
          {banner.text}
        </p>
      )}
      {ordersActivated && (
        <p role="status" className="text-sm rounded-lg px-3 py-2.5 bg-success-50 text-success-700">
          {t.ordersActivation.done}
        </p>
      )}

      <div className="grid gap-5 items-start lg:grid-cols-2">
        <DashboardCard>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-brand">{b.yourSubscription}</h2>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${BADGES[state].className}`}>
              {BADGES[state].label}
            </span>
          </div>
          <p className="text-sm text-ink/70 mt-2">{explanation()}</p>

          {modules.length > 0 ? (
            <ul className="mt-4 border border-brand/10 rounded-lg divide-y divide-brand/10">
              {modules.map((m) => (
                <li key={m} className="flex items-center justify-between gap-4 px-3 sm:px-4 py-3 text-sm">
                  <span className="min-w-0 break-words">{moduleName(m)}</span>
                  <span className="whitespace-nowrap">{price(modulePrice(m, groupDiscount))}</span>
                </li>
              ))}
              <li className="flex flex-wrap items-center justify-between gap-x-4 px-3 sm:px-4 py-3 bg-surface rounded-b-lg">
                <span className="text-sm font-semibold">{b.monthlyTotal}</span>
                <span className="text-lg font-bold whitespace-nowrap">{price(total)}</span>
              </li>
            </ul>
          ) : (
            <p className="mt-4 text-sm text-ink/70">{b.noPaidModules}</p>
          )}

          {!canBill ? (
            <p className="mt-4 text-sm text-ink/70">{b.noPermission}</p>
          ) : (
            action &&
            !waiting && (
              <div className="mt-4 flex flex-col gap-3">
                {error && (
                  <p role="alert" className="text-sm text-danger-700">
                    {error}
                  </p>
                )}
                <Button className="w-full sm:w-auto sm:self-start" disabled={loading} onClick={() => openStripe(action)}>
                  {action === "checkout"
                    ? loading
                      ? b.redirecting
                      : b.subscribe
                    : loading
                      ? b.opening
                      : state === "past_due"
                        ? b.updatePayment
                        : b.manageBilling}
                </Button>
              </div>
            )
          )}
        </DashboardCard>

        {showOrders && (
          <OrdersActivation
            lock={ordersLock}
            pastDue={state === "past_due"}
            groupDiscount={groupDiscount}
            onActivated={() => setOrdersActivated(true)}
          />
        )}
      </div>

      {/* Con la prueba vencida, Módulos está bloqueado: no se enlaza. */}
      {canBill && state !== "trial_expired" && (
        <p className="text-sm text-ink/70">
          {b.footerBefore}
          <Link href="/dashboard/modules" className={`underline rounded-sm hover:text-brand ${focusRing}`}>
            {t.nav.modules}
          </Link>
          {state === "active" ? b.footerActive : subscribed ? b.footerPlain : b.footerNotSubscribed}
        </p>
      )}
    </div>
  );
}
