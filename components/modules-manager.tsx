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

// Citas y Smartlink ya no aparecen acá: Citas se dejó de vender como
// producto, y Smartlink pasó a ser gratis e incluido para cualquier
// tenant (ya no es algo que se active/desactive por módulo).
const MODULES: { type: ModuleType; label: string; description: string; icon: any }[] = [
  {
    type: "RESTAURANT",
    label: "Menú",
    description: "Menú digital con fotos, categorías y platos destacados.",
    icon: UtensilsCrossed,
  },
  {
    type: "ORDERS",
    label: "Orders",
    description: "Centraliza, acepta e imprime todos tus pedidos en un solo lugar.",
    icon: ShoppingBag,
  },
];

export default function ModulesManager({
  initialEnabled,
  initialPending,
  ordersLock,
  groupDiscount,
}: {
  groupDiscount: boolean;
  initialEnabled: ModuleType[];
  initialPending: ModuleType[];
  // Orders es un complemento de Menú + Zertoo Eats — sin ambos activos
  // no hay nada que Orders pueda centralizar, así que ni se ofrece
  // pedir la activación todavía (ver la misma regla en
  // POST /api/tenant/modules/request, que es la que de verdad la exige).
  ordersLock: OrdersLock | null;
}) {
  const { t } = useDashboardLang();
  const router = useRouter();
  const [enabled, setEnabled] = useState<ModuleType[]>(initialEnabled);
  const [pending, setPending] = useState<ModuleType[]>(initialPending);
  const [busy, setBusy] = useState<ModuleType | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function deactivate(type: ModuleType) {
    setBusy(type);
    setError(null);
    const prev = enabled;
    setEnabled((e) => e.filter((m) => m !== type));

    const res = await fetch("/api/tenant/modules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module: type, enabled: false }),
    });

    if (!res.ok) {
      setEnabled(prev);
      let message = "No se pudo desactivar el módulo";
      try {
        const body = await res.json();
        if (typeof body.error === "string") message = body.error;
      } catch {}
      setError(message);
      setBusy(null);
      return;
    }

    setBusy(null);
    router.refresh(); // el nav lateral debe actualizarse
  }

  async function requestActivation(type: ModuleType) {
    setBusy(type);
    setError(null);

    const res = await fetch("/api/tenant/modules/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module: type }),
    });

    if (!res.ok) {
      let message = "No se pudo enviar la solicitud";
      try {
        const body = await res.json();
        if (typeof body.error === "string") message = body.error;
      } catch {}
      setError(message);
      setBusy(null);
      return;
    }

    setPending((p) => (p.includes(type) ? p : [...p, type]));
    setBusy(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t.modules.title} subtitle={t.modules.subtitle} />

      <DashboardCard>
        <div className="flex flex-col gap-3">
          {MODULES.map((m) => {
            const isEnabled = enabled.includes(m.type);
            const isPending = pending.includes(m.type);
            const isLocked = m.type === "ORDERS" && ordersLock !== null && !isEnabled;
            return (
              <div
                key={m.type}
                className={`border border-[#002D09]/10 rounded-xl p-4 flex flex-wrap items-center gap-x-4 gap-y-3 sm:flex-nowrap ${isLocked ? "bg-[#F7F8F4]" : ""}`}
              >
                <div className="w-10 h-10 rounded-xl bg-[#F7F8F4] flex items-center justify-center shrink-0">
                  <m.icon size={18} className="text-[#002D09]" aria-hidden />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold">{m.label}</p>
                  <p className="text-xs text-[#343233]/70">{m.description}</p>
                  {isLocked ? (
                    <p className="text-xs text-[#343233]/70 mt-1">{ordersLock && t.ordersLock[ordersLock]}</p>
                  ) : (
                    !isEnabled && (
                      <p className="text-xs text-[#343233]/70 mt-1">
                        Recuerda que puedes activar módulos adicionales —{" "}
                        <span className="font-medium">{formatCurrency(modulePrice(m.type, groupDiscount), "USD")}/mes</span>
                      </p>
                    )
                  )}
                </div>

                {/* En celular la acción baja a su propia línea, alineada con el
                    texto, para que la descripción use todo el ancho. */}
                <div className="flex w-full pl-14 sm:w-auto sm:shrink-0 sm:pl-0">
                  {isEnabled ? (
                    <button
                      onClick={() => deactivate(m.type)}
                      disabled={busy === m.type || enabled.length === 1}
                      title={enabled.length === 1 ? "Necesitas al menos un módulo activo" : undefined}
                      className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg shrink-0 bg-[#F7F8F4] text-[#002D09] disabled:opacity-40"
                    >
                      <Check size={13} aria-hidden />
                      Activo
                    </button>
                  ) : m.type === "ORDERS" && !isLocked ? (
                    // Orders se activa y se paga en Facturación, sin solicitud.
                    <a
                      href="/dashboard/billing#orders"
                      className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg shrink-0 bg-[#E7FF00] text-[#002D09]"
                    >
                      <CreditCard size={13} aria-hidden />
                      Activar en Facturación
                    </a>
                  ) : isPending ? (
                    <span className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg shrink-0 bg-amber-50 text-amber-700">
                      <Clock size={13} aria-hidden />
                      Solicitud enviada
                    </span>
                  ) : isLocked && ordersLock === "needsEats" ? (
                    <OrdersLockLink lock={ordersLock} />
                  ) : isLocked ? (
                    <span className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg shrink-0 bg-[#F7F8F4] text-[#343233]/70">
                      <Lock size={13} aria-hidden />
                      Bloqueado
                    </span>
                  ) : (
                    <button
                      onClick={() => requestActivation(m.type)}
                      disabled={busy === m.type}
                      className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg shrink-0 bg-[#E7FF00] text-[#002D09] disabled:opacity-40"
                    >
                      <Send size={13} aria-hidden />
                      Solicitar activación
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {error && <p className="text-red-600 text-sm mt-3">{error}</p>}

        <p className="text-xs text-[#343233]/70 mt-4">
          Zertoo Orders se activa al momento desde Facturación. Puedes desactivarlo cuando
          quieras desde esta pantalla.
        </p>
      </DashboardCard>
    </div>
  );
}
