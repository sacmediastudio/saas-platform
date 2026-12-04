"use client";

import { Download } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { useHydrated } from "@/lib/use-hydrated";
import PageHeader from "@/components/page-header";
import { Button } from "@/components/button";

interface Customer {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  fromBooking: boolean;
  fromReview: boolean;
  fromMenuLead: boolean;
  fromOrder: boolean;
  loyaltyStamps: number | null;
  lastSeenAt: string;
}

function sourceLabel(c: Customer, t: ReturnType<typeof useDashboardLang>["t"]): string {
  const parts: string[] = [];
  if (c.fromBooking) parts.push(t.customers.sourceBookings);
  if (c.fromReview) parts.push(t.customers.sourceReviews);
  if (c.fromMenuLead) parts.push(t.customers.sourceMenu);
  if (c.fromOrder) parts.push(t.customers.sourceOrder);
  return parts.join(" · ") || "—";
}

// El nombre lo escribe el cliente final: si empieza como una fórmula, se
// antepone un apóstrofo para que la hoja de cálculo no la ejecute. Los
// teléfonos con "+" quedan tal cual.
function safeCell(value: string) {
  return /^[=@\t\r]|^[+-](?![\d\s().-]*$)/.test(value) ? `'${value}` : value;
}

function exportCsv(customers: Customer[], t: ReturnType<typeof useDashboardLang>["t"], lang: "es" | "en") {
  const rows = [
    t.customers.csvHeaders,
    ...customers.map((c) => [
      c.name ?? "",
      c.email,
      c.phone ?? "",
      sourceLabel(c, t),
      c.loyaltyStamps !== null ? String(c.loyaltyStamps) : "",
      new Date(c.lastSeenAt).toLocaleDateString(lang),
    ]),
  ];
  const csv = rows.map((r) => r.map((cell) => `"${safeCell(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  // La marca inicial (BOM) hace que Excel muestre bien los acentos.
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = t.customers.csvFilename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function CustomersView({ customers }: { customers: Customer[] }) {
  const { t, lang } = useDashboardLang();
  const hydrated = useHydrated();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t.customers.title}
        subtitle={t.customers.subtitle(customers.length)}
        actions={
          <Button
            variant="secondary"
            onClick={() => exportCsv(customers, t, lang)}
            disabled={customers.length === 0}
            className="w-full sm:w-auto"
          >
            <Download size={16} aria-hidden />
            {t.customers.exportCsv}
          </Button>
        }
      />

      <DashboardCard>
        {customers.length === 0 ? (
          <p className="text-sm text-ink/70">{t.customers.empty}</p>
        ) : (
          <ul className="border border-brand/10 rounded-lg divide-y divide-brand/10">
            {customers.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 sm:px-4 py-3">
                <div className="min-w-0 flex-1 basis-60 break-words">
                  <p className="text-sm font-semibold">{c.name ?? c.email}</p>
                  {/* Sin nombre, el correo ya es el título: no se repite. */}
                  {c.name && <p className="text-xs text-ink/70 break-all">{c.email}</p>}
                  {c.phone && <p className="text-xs text-ink/70">{c.phone}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <span className="text-xs px-2 py-1 rounded-lg bg-surface">{sourceLabel(c, t)}</span>
                  {c.loyaltyStamps !== null && (
                    <span className="text-xs px-2 py-1 rounded-lg bg-warning-50 text-warning-800">
                      <span aria-hidden>★ </span>
                      {t.customers.loyaltyStamps(c.loyaltyStamps)}
                    </span>
                  )}
                  <span className="text-xs text-ink/70 ml-auto sm:ml-2 sm:min-w-[7.5rem] sm:text-right">
                    {hydrated &&
                      `${t.customers.lastSeen}: ${new Date(c.lastSeenAt).toLocaleDateString(lang, { day: "numeric", month: "short" })}`}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DashboardCard>
    </div>
  );
}
