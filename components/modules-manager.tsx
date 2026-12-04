"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UtensilsCrossed, Check, Clock, Send, ShoppingBag, Lock, CreditCard } from "lucide-react";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import DashboardCard from "@/components/dashboard-card";
import OrdersLockLink from "@/components/orders-lock-link";
import type { OrdersLock } from "@/lib/orders-lock";
import { formatCurrency } from "@/lib/currency";
import { modulePrice, type ModuleType } from "@/lib/modules";
import PageHeader from "@/components/page-header";
import { Button, linkButtonClass } from "@/components/button";
import { useConfirm } from "@/components/confirm-dialog";
import { serverErrorText } from "@/lib/server-error-text";

// Citas y Smartlink ya no aparecen acá: Citas se dejó de vender como
// producto, y Smartlink pasó a ser gratis e incluido para cualquier
// tenant (ya no es algo que se active/desactive por módulo).
const MODULES = [
  { type: "RESTAURANT", icon: UtensilsCrossed },
  { type: "ORDERS", icon: ShoppingBag },
] as const;

type SoldModule = (typeof MODULES)[number]["type"];

const badge = "inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md";

export default function ModulesManager({
  initialEnabled,
  initialPending,
  ordersLock,
  groupDiscount,
  eatsActive,
  billed,
}: {
  initialEnabled: ModuleType[];
  initialPending: ModuleType[];
  // Orders es un complemento de Menú + Zertoo Eats — sin ambos activos
  // no hay nada que Orders pueda centralizar, así que ni se ofrece
  // pedir la activación todavía (ver la misma regla en
  // POST /api/tenant/modules/request, que es la que de verdad la exige).
  ordersLock: OrdersLock | null;
  groupDiscount: boolean;
  eatsActive: boolean;
  billed: boolean;
}) {
  const { t } = useDashboardLang();
  const m = t.modules;
  const router = useRouter();
  const ask = useConfirm();
  const [enabled, setEnabled] = useState<ModuleType[]>(initialEnabled);
  const [pending, setPending] = useState<ModuleType[]>(initialPending);
  const [busy, setBusy] = useState<ModuleType | null>(null);
  const [failed, setFailed] = useState<{ type: ModuleType; text: string } | null>(null);

  async function deactivate(type: SoldModule) {
    const detail = [
      type === "RESTAURANT" ? m.confirmMenu : m.confirmOrders,
      type === "RESTAURANT" && eatsActive ? m.confirmEats : null,
      billed ? m.confirmBilled : null,
    ]
      .filter(Boolean)
      .join("\n\n");
    if (!(await ask({ title: m.confirmTitle(m.names[type]), detail, action: m.confirmAction, danger: true }))) return;

    setBusy(type);
    setFailed(null);
    const res = await fetch("/api/tenant/modules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module: type, enabled: false }),
    }).catch(() => null);

    if (res?.ok) {
      setEnabled((list) => list.filter((x) => x !== type));
      router.refresh(); // el menú lateral y el bloqueo de Orders cambian
    } else {
      setFailed({ type, text: res ? await serverErrorText(res, t.serverErrors, m.deactivateFailed) : m.deactivateFailed });
    }
    setBusy(null);
  }

  async function requestActivation(type: SoldModule) {
    setBusy(type);
    setFailed(null);
    const res = await fetch("/api/tenant/modules/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module: type }),
    }).catch(() => null);

    if (res?.ok) setPending((list) => (list.includes(type) ? list : [...list, type]));
    else setFailed({ type, text: res ? await serverErrorText(res, t.serverErrors, m.requestFailed) : m.requestFailed });
    setBusy(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={m.title} subtitle={m.subtitle} />

      <DashboardCard>
        <ul className="border border-brand/10 rounded-lg divide-y divide-brand/10">
          {MODULES.map(({ type, icon: Icon }) => {
            const name = m.names[type];
            const isEnabled = enabled.includes(type);
            const isLocked = type === "ORDERS" && ordersLock !== null && !isEnabled;
            // Orders se activa y se paga en Facturación, sin solicitud.
            const isPending = !isEnabled && type !== "ORDERS" && pending.includes(type);
            const isOnly = isEnabled && enabled.length === 1;
            // El menú no se puede quitar mientras Orders dependa de él.
            const neededByOrders = isEnabled && type === "RESTAURANT" && enabled.includes("ORDERS");

            let action: React.ReactNode = null;
            if (isEnabled) {
              if (!isOnly && !neededByOrders) {
                action = (
                  <Button
                    variant="quietDanger"
                    onClick={() => deactivate(type)}
                    disabled={busy === type}
                    aria-label={m.deactivateNamed(name)}
                  >
                    {m.deactivate}
                  </Button>
                );
              }
            } else if (isLocked) {
              // "Falta el Menú" no lleva a ningún lado: se pide acá mismo.
              if (ordersLock === "needsEats") {
                action = <OrdersLockLink lock={ordersLock} className="w-full sm:w-auto" />;
              }
            } else if (type === "ORDERS") {
              action = (
                <a href="/dashboard/billing#orders" className={linkButtonClass("primary", "w-full sm:w-auto")}>
                  <CreditCard size={16} aria-hidden />
                  {m.activateInBilling}
                </a>
              );
            } else if (!isPending) {
              action = (
                <Button
                  onClick={() => requestActivation(type)}
                  disabled={busy === type}
                  aria-label={m.requestNamed(name)}
                  className="w-full sm:w-auto"
                >
                  <Send size={16} aria-hidden />
                  {m.request}
                </Button>
              );
            }

            return (
              <li key={type} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-3 sm:px-4 py-4">
                <div className="flex items-start gap-3 min-w-0 flex-1 basis-60">
                  <Icon size={18} className="text-brand shrink-0 mt-0.5" aria-hidden />
                  <div className="min-w-0 flex-1 break-words">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-brand">{name}</h2>
                      {isEnabled ? (
                        <span className={`${badge} bg-success-50 text-success-700`}>
                          <Check size={12} aria-hidden />
                          {m.active}
                        </span>
                      ) : isPending ? (
                        <span role="status" className={`${badge} bg-warning-50 text-warning-700`}>
                          <Clock size={12} aria-hidden />
                          {m.requestSent}
                        </span>
                      ) : isLocked ? (
                        <span className={`${badge} bg-surface text-ink/70`}>
                          <Lock size={12} aria-hidden />
                          {m.locked}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm text-ink/70 mt-1">{m.descriptions[type]}</p>
                    <p className="text-sm font-medium mt-1">
                      {m.price(formatCurrency(modulePrice(type, groupDiscount), "USD"))}
                    </p>
                    {isLocked && ordersLock && <p className="text-sm text-ink/70 mt-1">{t.ordersLock[ordersLock]}</p>}
                    {isPending && <p className="text-sm text-ink/70 mt-1">{m.requestSentHint}</p>}
                    {isOnly && <p className="text-sm text-ink/70 mt-1">{m.onlyModule}</p>}
                    {neededByOrders && !isOnly && <p className="text-sm text-ink/70 mt-1">{m.neededByOrders}</p>}
                  </div>
                </div>
                {action && <div className="w-full sm:w-auto flex justify-end">{action}</div>}
                {failed?.type === type && (
                  <p role="alert" className="w-full text-sm text-danger-700">
                    {failed.text}
                  </p>
                )}
              </li>
            );
          })}
        </ul>

        <p className="text-xs text-ink/70 mt-4">{m.footer}</p>
      </DashboardCard>
    </div>
  );
}
