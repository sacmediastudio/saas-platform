"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { modulePrice } from "@/lib/modules";
import { formatCurrency } from "@/lib/currency";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { serverErrorText } from "@/lib/server-error-text";
import { Button } from "@/components/button";
import DashboardCard from "@/components/dashboard-card";
import OrdersLockLink from "@/components/orders-lock-link";
import type { OrdersLock } from "@/lib/orders-lock";

type Preview = {
  mode: "checkout" | "charge" | "included";
  amountDueNow: number | null;
  monthlyPrice: number;
  renewsAt: string | null;
};

// Activación de Zertoo Orders desde Facturación. Primero se muestra
// cuánto se va a cobrar y solo se cobra al confirmar.
export default function OrdersActivation({
  lock,
  pastDue,
  groupDiscount,
  onActivated,
}: {
  lock: OrdersLock | null;
  /** Con un cobro atrasado el servidor no deja sumar nada: se avisa antes. */
  pastDue: boolean;
  groupDiscount: boolean;
  onActivated: () => void;
}) {
  const { t, lang } = useDashboardLang();
  const o = t.ordersActivation;
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const monthly = formatCurrency(modulePrice("ORDERS", groupDiscount), "USD");
  const blocked = lock ? t.ordersLock[lock] : pastDue ? o.pastDue : null;

  async function call(method: "GET" | "POST") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/orders", { method });
      if (!res.ok) {
        setError(await serverErrorText(res, t.serverErrors, o.error));
        return null;
      }
      return await res.json();
    } catch {
      setError(o.error);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    const body = await call("GET");
    if (body) setPreview(body as Preview);
  }

  async function confirmActivation() {
    const body = await call("POST");
    if (!body) return;
    if (body.url) {
      window.location.href = body.url;
      return;
    }
    setPreview(null);
    onActivated();
    router.refresh();
  }

  function explain(p: Preview): string {
    const amount = p.amountDueNow === null ? "" : formatCurrency(p.amountDueNow, "USD");
    if (p.mode === "checkout") return o.checkout.replace("{total}", amount);
    if (p.mode === "included") return o.included.replace("{monthly}", monthly);
    const date = p.renewsAt
      ? new Date(p.renewsAt).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" })
      : o.nextRenewal;
    return o.charge.replace("{now}", amount).replace("{date}", date).replace("{monthly}", monthly);
  }

  const confirmLabel =
    preview?.mode === "charge" ? o.confirmCharge : preview?.mode === "checkout" ? o.confirmCheckout : o.confirmIncluded;

  return (
    <div id="orders" className="scroll-mt-20">
      <DashboardCard>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 className="text-base font-semibold text-brand">Zertoo Orders</h2>
          <span className="text-sm whitespace-nowrap">
            {monthly}
            {t.billing.perMonth}
          </span>
        </div>
        <p className="text-sm text-ink/70 mt-2">{o.description}</p>

        <div className="mt-4 flex flex-col gap-3">
          {blocked ? (
            <>
              <p className="flex items-start gap-2 text-sm text-ink/70">
                <Lock size={15} className="shrink-0 mt-0.5" aria-hidden />
                {blocked}
              </p>
              {lock && <OrdersLockLink lock={lock} className="w-full sm:w-auto sm:self-start" />}
            </>
          ) : preview ? (
            <>
              <p role="status" className="text-sm bg-surface rounded-lg px-3 py-2.5">
                {explain(preview)}
              </p>
              {error && (
                <p role="alert" className="text-sm text-danger-700">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="secondary"
                  className="flex-auto sm:flex-none"
                  disabled={busy}
                  onClick={() => {
                    setPreview(null);
                    setError(null);
                  }}
                >
                  {t.common.cancel}
                </Button>
                <Button className="flex-auto sm:flex-none" disabled={busy} onClick={confirmActivation}>
                  {busy ? o.wait : confirmLabel}
                </Button>
              </div>
            </>
          ) : (
            <>
              {error && (
                <p role="alert" className="text-sm text-danger-700">
                  {error}
                </p>
              )}
              <Button className="w-full sm:w-auto sm:self-start" disabled={busy} onClick={start}>
                {busy ? o.wait : o.activate}
              </Button>
            </>
          )}
        </div>
      </DashboardCard>
    </div>
  );
}
