"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingBag, Lock } from "lucide-react";
import { modulePrice } from "@/lib/modules";
import { formatCurrency } from "@/lib/currency";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import OrdersLockLink from "@/components/orders-lock-link";
import type { OrdersLock } from "@/lib/orders-lock";

type Preview = {
  mode: "checkout" | "charge" | "included";
  amountDueNow: number | null;
  monthlyPrice: number;
  renewsAt: string | null;
};

const COPY = {
  es: {
    description: "Centraliza, acepta e imprime todos tus pedidos en un solo lugar, incluidos los de Zertoo Eats, sin comisión.",
    activate: "Activar Zertoo Orders",
    loading: "Un momento…",
    cancel: "Cancelar",
    confirmCharge: "Confirmar y pagar",
    confirmCheckout: "Ir a la página de pago",
    confirmIncluded: "Activar",
    charge: (now: string, date: string, monthly: string) =>
      `Hoy se cobrarán ${now} a tu tarjeta guardada: la parte proporcional hasta ${date}. Desde esa fecha, Orders suma ${monthly} al mes.`,
    checkout: (total: string) =>
      `Vas a la página de pago segura de Stripe. Tu suscripción quedará en ${total} al mes, Orders incluido.`,
    included: (monthly: string) => `No se cobra nada hoy. Orders se factura con tu suscripción (${monthly} al mes).`,
    done: "Zertoo Orders ya está activo.",
    error: "No se pudo completar. Inténtalo de nuevo.",
    soon: "la próxima renovación",
  },
  en: {
    description: "Manage, accept and print all your orders in one place, including Zertoo Eats orders, with no commission.",
    activate: "Activate Zertoo Orders",
    loading: "One moment…",
    cancel: "Cancel",
    confirmCharge: "Confirm and pay",
    confirmCheckout: "Go to payment page",
    confirmIncluded: "Activate",
    charge: (now: string, date: string, monthly: string) =>
      `Today we'll charge ${now} to your saved card: the prorated amount until ${date}. From then on, Orders adds ${monthly} per month.`,
    checkout: (total: string) =>
      `You'll go to Stripe's secure payment page. Your subscription will be ${total} per month, Orders included.`,
    included: (monthly: string) => `Nothing is charged today. Orders is billed with your subscription (${monthly} per month).`,
    done: "Zertoo Orders is now active.",
    error: "We couldn't complete this. Please try again.",
    soon: "your next renewal",
  },
};

// Activación de Zertoo Orders desde Facturación. Primero se muestra
// cuánto se va a cobrar y solo se cobra al confirmar.
export default function OrdersActivation({ lock, groupDiscount }: { lock: OrdersLock | null; groupDiscount: boolean }) {
  const { t, lang } = useDashboardLang();
  const c = lang === "en" ? COPY.en : COPY.es;
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const monthly = formatCurrency(modulePrice("ORDERS", groupDiscount), "USD");

  async function call(method: "GET" | "POST") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/orders", { method });
      const body = await res.json();
      if (!res.ok) {
        setError(typeof body?.error === "string" ? body.error : c.error);
        return null;
      }
      return body;
    } catch {
      setError(c.error);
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
    setDone(true);
    setPreview(null);
    router.refresh();
  }

  function explain(p: Preview): string {
    const amount = p.amountDueNow === null ? "" : formatCurrency(p.amountDueNow, "USD");
    if (p.mode === "checkout") return c.checkout(amount);
    if (p.mode === "included") return c.included(monthly);
    const date = p.renewsAt
      ? new Date(p.renewsAt).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" })
      : c.soon;
    return c.charge(amount, date, monthly);
  }

  if (done) {
    return <p className="text-sm text-green-700 bg-green-50 rounded-lg px-3 py-2">{c.done}</p>;
  }

  return (
    <div id="orders" className="border border-[#002D09]/10 rounded-lg p-5">
      <div className="flex items-center justify-between gap-3 mb-2">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <ShoppingBag size={15} className="text-[#002D09]" aria-hidden />
          Zertoo Orders
        </span>
        <span className="text-sm font-medium whitespace-nowrap">
          {monthly}
          {lang === "en" ? "/mo" : "/mes"}
        </span>
      </div>
      <p className="text-xs text-[#343233]/70 mb-4">{c.description}</p>

      {lock ? (
        <>
          <p className="flex items-start gap-1.5 text-xs text-[#343233]/70">
            <Lock size={13} className="shrink-0 mt-px" aria-hidden />
            {t.ordersLock[lock]}
          </p>
          <OrdersLockLink lock={lock} className="w-full mt-3" />
        </>
      ) : preview ? (
        <>
          <p className="text-sm bg-[#F7F8F4] rounded-lg px-3 py-2.5 mb-3">{explain(preview)}</p>
          <div className="flex gap-2">
            <button
              onClick={confirmActivation}
              disabled={busy}
              className="flex-1 py-2.5 rounded-lg bg-[#E7FF00] text-[#002D09] text-sm font-semibold hover:brightness-105 disabled:opacity-50"
            >
              {busy
                ? c.loading
                : preview.mode === "charge"
                  ? c.confirmCharge
                  : preview.mode === "checkout"
                    ? c.confirmCheckout
                    : c.confirmIncluded}
            </button>
            <button
              onClick={() => setPreview(null)}
              disabled={busy}
              className="px-4 py-2.5 rounded-lg border border-[#002D09]/15 text-sm font-medium disabled:opacity-50"
            >
              {c.cancel}
            </button>
          </div>
        </>
      ) : (
        <button
          onClick={start}
          disabled={busy}
          className="w-full py-2.5 rounded-lg bg-[#E7FF00] text-[#002D09] text-sm font-semibold hover:brightness-105 disabled:opacity-50"
        >
          {busy ? c.loading : c.activate}
        </button>
      )}

      {error && <p className="text-red-600 text-sm mt-3">{error}</p>}
    </div>
  );
}
