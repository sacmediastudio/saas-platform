"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import PageHeader from "@/components/page-header";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { formatCurrency } from "@/lib/currency";
import type { SalesHistory } from "@/lib/sales-history";

const shift = (label: string, days: number) => new Date(Date.parse(`${label}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const href = (from: string, to: string) => `/dashboard/sales?from=${from}&to=${to}`;

export default function SalesView({
  from,
  to,
  today,
  history,
  currency,
  timeZone,
}: {
  from: string;
  to: string;
  today: string;
  history: SalesHistory;
  currency: string;
  timeZone: string;
}) {
  const { t, lang } = useDashboardLang();
  const s = t.salesHistory;
  const money = (n: number) => formatCurrency(n, currency);
  const locale = lang === "es" ? "es-419" : "en-US";
  const dayName = (label: string) =>
    new Date(`${label}T00:00:00Z`).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const time = (iso: string) => new Date(iso).toLocaleTimeString("es-419", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });

  const monthStart = `${today.slice(0, 7)}-01`;
  const prevMonthEnd = shift(monthStart, -1);
  const presets = [
    { label: s.today, from: today, to: today },
    { label: s.yesterday, from: shift(today, -1), to: shift(today, -1) },
    { label: s.last7, from: shift(today, -6), to: today },
    { label: s.thisMonth, from: monthStart, to: today },
    { label: s.lastMonth, from: `${prevMonthEnd.slice(0, 7)}-01`, to: prevMonthEnd },
  ];
  // Dos accesos pueden cubrir las mismas fechas (los primeros días del mes): se marca uno.
  const selected = presets.findIndex((p) => p.from === from && p.to === to);
  const { summary, days, sales } = history;
  const singleDay = from === to;

  const stats = [
    { label: s.count, value: String(summary.count) },
    { label: s.cash, value: money(summary.cash) },
    { label: s.card, value: money(summary.card) },
    { label: s.transfer, value: money(summary.transfer) },
    { label: s.refunded, value: money(summary.refunded) },
  ];

  const where = (sale: SalesHistory["sales"][number]) =>
    sale.fulfillment === "DINE_IN" ? sale.tableName ?? sale.customerName : `${s.fulfillment[sale.fulfillment]} · ${sale.customerName}`;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={s.title} subtitle={singleDay ? dayName(from) : `${dayName(from)} – ${dayName(to)}`} />

      <DashboardCard>
        <nav aria-label={s.range} className="flex flex-wrap gap-2">
          {presets.map((p, i) => {
            const active = i === selected;
            return (
              <Link
                key={p.label}
                href={href(p.from, p.to)}
                aria-current={active ? "page" : undefined}
                className={`min-h-11 inline-flex items-center rounded-lg px-4 text-sm font-medium ${active ? "bg-brand text-white" : "bg-surface text-ink"}`}
              >
                {p.label}
              </Link>
            );
          })}
        </nav>
        {/* Formulario normal: las fechas quedan en la dirección y se pueden compartir o guardar. */}
        <form key={`${from}${to}`} action="/dashboard/sales" className="flex flex-wrap items-end gap-3 mt-4">
          <label className="flex flex-col gap-1 text-xs font-medium text-ink/70">
            {s.from}
            <input type="date" name="from" defaultValue={from} max={today} required className="min-h-11 rounded-lg border border-black/10 px-3 text-sm text-ink" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-ink/70">
            {s.to}
            <input type="date" name="to" defaultValue={to} max={today} required className="min-h-11 rounded-lg border border-black/10 px-3 text-sm text-ink" />
          </label>
          <button type="submit" className="min-h-11 rounded-lg border border-brand/20 px-5 text-sm font-semibold">
            {s.show}
          </button>
        </form>
      </DashboardCard>

      <DashboardCard>
        <p className="text-sm text-ink/70">{s.net}</p>
        <p className="text-3xl font-bold tracking-tight">{money(summary.net)}</p>
        <dl className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-4">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-lg bg-surface p-3">
              <dt className="text-xs text-ink/70">{stat.label}</dt>
              <dd className="text-lg font-semibold">{stat.value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-ink/70 mt-3">{s.note}</p>
      </DashboardCard>

      {summary.tips > 0 && (
        <DashboardCard>
          <p className="text-sm text-ink/70">{s.tips}</p>
          <p className="text-2xl font-bold tracking-tight">{money(summary.tips)}</p>
          <h2 className="text-sm font-semibold mt-4 mb-1">{s.tipsByWaiter}</h2>
          <ul className="divide-y divide-black/[0.06] text-sm tabular-nums">
            {history.tipsByWaiter.map((w) => (
              <li key={w.name ?? ""} className="flex justify-between gap-3 py-2">
                <span className="min-w-0 break-words">{w.name ?? s.noWaiter}</span>
                <span className="shrink-0 font-medium">{money(w.tips)}</span>
              </li>
            ))}
          </ul>
        </DashboardCard>
      )}

      {summary.count === 0 ? (
        <DashboardCard>
          <p className="text-sm text-ink/70">{s.empty}</p>
        </DashboardCard>
      ) : singleDay ? (
        <DashboardCard>
          <h2 className="text-base font-semibold mb-2">{s.salesTitle}</h2>
          <ul className="divide-y divide-black/[0.06]">
            {sales.map((sale) => (
              <li key={sale.id}>
                <details className="group">
                  <summary className="flex items-center gap-3 py-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    <ChevronDown size={16} aria-hidden className="shrink-0 text-ink/50 group-open:rotate-180" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold break-words">{where(sale)}</span>
                      <span className="block text-xs text-ink/70">
                        {[time(sale.paidAt), `#${sale.id.slice(-5).toUpperCase()}`, sale.methods.map((m) => (m === "CASH" ? s.cash : m === "CARD" ? s.card : s.transfer)).join(" + ")]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      {sale.refunded > 0 && <span className="block text-xs text-danger-700">{s.refundedSale(money(sale.refunded))}</span>}
                    </span>
                    <span className="text-sm font-bold shrink-0">{money(sale.total)}</span>
                  </summary>
                  <div className="pl-7 pb-3 text-sm">
                    {sale.items.map((item) => (
                      <p key={item.id} className="flex justify-between gap-3">
                        <span className="break-words min-w-0">
                          {item.quantity}× {item.name}
                        </span>
                        <span className="shrink-0">{money(item.price * item.quantity)}</span>
                      </p>
                    ))}
                    {sale.tips > 0 && <p className="flex justify-between gap-3 mt-1 text-ink/70"><span>{s.tips}</span><span>{money(sale.tips)}</span></p>}
                    {sale.waiterName && <p className="text-xs text-ink/70 mt-2">{s.waiter(sale.waiterName)}</p>}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </DashboardCard>
      ) : (
        <DashboardCard>
          <h2 className="text-base font-semibold mb-2">{s.byDay}</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm whitespace-nowrap">
              <thead>
                <tr className="text-xs text-ink/70 text-right">
                  <th scope="col" className="py-2 text-left font-medium">{s.day}</th>
                  <th scope="col" className="py-2 pl-4 font-medium">{s.count}</th>
                  <th scope="col" className="py-2 pl-4 font-medium">{s.cash}</th>
                  <th scope="col" className="py-2 pl-4 font-medium">{s.card}</th>
                  <th scope="col" className="py-2 pl-4 font-medium">{s.transfer}</th>
                  <th scope="col" className="py-2 pl-4 font-medium">{s.refunded}</th>
                  <th scope="col" className="py-2 pl-4 font-medium">{s.net}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {days.map((d) => (
                  <tr key={d.date} className="text-right tabular-nums">
                    <th scope="row" className="text-left font-semibold">
                      <Link href={href(d.date, d.date)} className="inline-flex min-h-11 items-center underline underline-offset-2">
                        {dayName(d.date)}
                      </Link>
                    </th>
                    <td className="pl-4">{d.count}</td>
                    <td className="pl-4">{money(d.cash)}</td>
                    <td className="pl-4">{money(d.card)}</td>
                    <td className="pl-4">{money(d.transfer)}</td>
                    <td className="pl-4">{money(d.refunded)}</td>
                    <td className="pl-4 font-bold">{money(d.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DashboardCard>
      )}
    </div>
  );
}
