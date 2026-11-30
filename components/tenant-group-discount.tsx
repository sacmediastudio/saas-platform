"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MODULE_PRICES, GROUP_MODULE_PRICES } from "@/lib/modules";
import { formatCurrency } from "@/lib/currency";

const usd = (n: number) => formatCurrency(n, "USD");

// Interruptor del precio multi-restaurante en la ficha del negocio.
export default function TenantGroupDiscount({
  tenantId,
  tenantName,
  active,
}: {
  tenantId: string;
  tenantName: string;
  active: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const menu = GROUP_MODULE_PRICES.RESTAURANT!;
  const orders = GROUP_MODULE_PRICES.ORDERS!;

  async function toggle() {
    const question = active
      ? `¿Quitar el precio multi-restaurante a "${tenantName}"? Vuelve a Menú ${usd(MODULE_PRICES.RESTAURANT)} y Orders ${usd(MODULE_PRICES.ORDERS)}. Si tiene suscripción en Stripe, rige desde la próxima renovación.`
      : `¿Activar el precio multi-restaurante para "${tenantName}"? Menú ${usd(menu)} y Orders ${usd(orders)}. Si tiene suscripción en Stripe, rige desde la próxima renovación. Si ya tiene un cupón de descuento, quítalo para no descontar dos veces.`;
    if (!confirm(question)) return;

    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/tenants/${tenantId}/group-discount`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !active }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "No se pudo cambiar el precio.");
        return;
      }
      setMessage(data.message ?? null);
      router.refresh();
    } catch {
      setError("No se pudo cambiar el precio.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm">{active ? "Activado" : "Desactivado"}</p>
          <p className="text-xs text-[#343233]/60">
            Menú {usd(menu)} y Orders {usd(orders)} al mes, para cada restaurante adicional de un mismo dueño.
          </p>
        </div>
        <button
          onClick={toggle}
          disabled={busy}
          role="switch"
          aria-checked={active}
          aria-label="Precio multi-restaurante"
          className={`relative w-11 h-6 rounded-full shrink-0 transition-colors disabled:opacity-40 ${active ? "bg-[#002D09]" : "bg-[#002D09]/20"}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${active ? "translate-x-5" : ""}`}
          />
        </button>
      </div>
      {message && <p className="text-sm text-green-700 mt-2">{message}</p>}
      {error && <p className="text-red-600 text-sm mt-2">{error}</p>}
    </div>
  );
}
