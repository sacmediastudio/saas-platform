"use client";

import { ChevronDown } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { formatCurrency } from "@/lib/currency";
import type { loadCashReport } from "@/lib/cash";

type Report = Awaited<ReturnType<typeof loadCashReport>>;

// Cierres de caja de las fechas elegidas. No aparece hasta que el negocio usa la caja.
export default function CashClosings({ report, includeOpen, timeZone }: { report: Report; includeOpen: boolean; timeZone: string }) {
  const { t, lang } = useDashboardLang();
  const c = t.salesHistory.cashbox;
  const open = includeOpen ? report.open : null;
  if (!open && report.closed.length === 0) return null;

  const when = (value: Date | string) =>
    new Date(value).toLocaleString(lang === "es" ? "es-419" : "en-US", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    });

  return (
    <DashboardCard>
      <h2 className="text-base font-semibold">{c.title}</h2>
      <p className="text-xs text-ink/70 mt-1">{c.help}</p>

      {open && (
        <div className="rounded-lg bg-surface p-3 mt-3">
          <p className="text-sm font-semibold">{c.openNow(open.openedByName)}</p>
          <p className="text-xs text-ink/70">{when(open.openedAt)}</p>
          <p className="text-xs text-ink/70 mt-2">{c.expectedNow}</p>
          <p className="text-lg font-semibold">{formatCurrency(open.totals.expected, open.currency)}</p>
        </div>
      )}

      <ul className="divide-y divide-black/[0.06] mt-2">
        {report.closed.map((s) => {
          const money = (n: number, currency = s.currency) => formatCurrency(n, currency);
          const result = s.difference === 0 ? c.exact : s.difference > 0 ? c.over(money(s.difference)) : c.short(money(-s.difference));
          const lines: [string, number][] = [
            [c.opening, s.totals.opening],
            [c.cashSales, s.totals.cashSales],
            // Los cierres anteriores a las propinas no traen este dato.
            ...((s.totals.cashTips ?? 0) > 0 ? ([[c.cashTips, s.totals.cashTips]] as [string, number][]) : []),
            [c.cashRefunds, 0 - s.totals.cashRefunds],
            [c.paidIn, s.totals.paidIn],
            [c.paidOut, 0 - s.totals.paidOut],
          ];
          return (
            <li key={s.id}>
              <details className="group">
                <summary className="flex items-center gap-3 py-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                  <ChevronDown size={16} aria-hidden className="shrink-0 text-ink/50 group-open:rotate-180" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{when(s.closedAt)}</span>
                    <span className="block text-xs text-ink/70 break-words">{c.by(s.openedByName, s.closedByName)}</span>
                  </span>
                  <span className={`text-sm font-bold shrink-0 ${s.difference < 0 ? "text-danger-700" : ""}`}>{result}</span>
                </summary>

                <dl className="pl-7 pb-3 text-sm tabular-nums">
                  {lines.map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-3">
                      <dt className="text-ink/70">{label}</dt>
                      <dd>{money(value)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-black/10 mt-1 pt-1 font-semibold">
                    <dt>{c.expected}</dt>
                    <dd>{money(s.expectedTotal)}</dd>
                  </div>
                  <div className="flex justify-between gap-3 font-semibold">
                    <dt>{c.counted}</dt>
                    <dd className="text-right">
                      {money(s.countedTotal)}
                      {s.secondaryCurrency && (
                        <span className="block text-xs font-normal text-ink/70">
                          {money(s.countedMain)} + {money(s.countedSecondary, s.secondaryCurrency)}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 mt-2">
                    <dt className="text-ink/70">{c.cardSales}</dt>
                    <dd>{money(s.totals.cardSales - s.totals.cardRefunds)}</dd>
                  </div>
                  {/* Los cierres anteriores a las transferencias no traen este dato. */}
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink/70">{c.transferSales}</dt>
                    <dd>{money((s.totals.transferSales ?? 0) - (s.totals.transferRefunds ?? 0))}</dd>
                  </div>
                  {(s.totals.cardTips ?? 0) > 0 && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink/70">{c.cardTips}</dt>
                      <dd>{money(s.totals.cardTips)}</dd>
                    </div>
                  )}
                  {(s.totals.transferTips ?? 0) > 0 && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink/70">{c.transferTips}</dt>
                      <dd>{money(s.totals.transferTips)}</dd>
                    </div>
                  )}
                </dl>

                <div className="pl-7 pb-3 text-xs text-ink/70 flex flex-col gap-1">
                  {s.movements.map((m) => (
                    <p key={m.id} className="break-words">
                      {m.direction === "IN" ? "+" : "−"}
                      {money(m.amount, m.currency)} · {m.reason}
                    </p>
                  ))}
                  {s.note && <p className="break-words">{c.note(s.note)}</p>}
                  {s.totals.outsideCash !== 0 && <p className="text-danger-700">{c.outside(money(s.totals.outsideCash))}</p>}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {report.closed.length === 0 && <p className="text-sm text-ink/70">{c.empty}</p>}
    </DashboardCard>
  );
}
