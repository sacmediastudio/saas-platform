"use client";

import Link from "next/link";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import type { OrdersLock } from "@/lib/orders-lock";

// Lleva a donde se destraba Orders. En los casos en que quien mira no
// puede hacer nada desde ahí, no muestra nada.
export default function OrdersLockLink({ lock, className = "" }: { lock: OrdersLock; className?: string }) {
  const { t } = useDashboardLang();
  if (lock !== "needsEats" && lock !== "needsMenu") return null;

  return (
    <Link
      href={lock === "needsEats" ? "/dashboard/settings#zertoo-eats" : "/dashboard/modules"}
      className={`inline-flex items-center justify-center min-h-11 px-4 rounded-lg bg-white border border-[#002D09]/20 text-sm font-semibold text-center text-[#002D09] hover:bg-[#F7F8F4] ${className}`}
    >
      {lock === "needsEats" ? t.ordersLock.eatsCta : t.ordersLock.modulesCta}
    </Link>
  );
}
