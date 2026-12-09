import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";
import DashboardCard from "@/components/dashboard-card";
import { RANGE_LABELS, getWebMetrics, parseRange, type MetricsRange } from "@/lib/web-metrics";

export const dynamic = "force-dynamic";

const nf = new Intl.NumberFormat("es");

function formatDay(iso: string) {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <DashboardCard className="!p-5">
      <p className="text-xs font-semibold text-[#343233]/60">{label}</p>
      <p className="mt-1 text-3xl font-extrabold tracking-tight text-[#002D09]">{nf.format(value)}</p>
      {hint && <p className="mt-1 text-xs text-[#343233]/50">{hint}</p>}
    </DashboardCard>
  );
}

function RankTable({
  title,
  empty,
  rows,
  countLabel,
}: {
  title: string;
  empty: string;
  rows: { key: string; name: string; count: number; visitors: number }[];
  countLabel: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <DashboardCard>
      <h2 className="mb-4 text-base font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-[#343233]/60">{empty}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-[#343233]/50">
              <th className="pb-2 font-semibold">#</th>
              <th className="pb-2 font-semibold">Nombre</th>
              <th className="pb-2 text-right font-semibold">{countLabel}</th>
              <th className="pb-2 text-right font-semibold">Personas</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key} className="border-t border-black/[0.05]">
                <td className="py-2 pr-2 text-[#343233]/50">{i + 1}</td>
                <td className="py-2 pr-3">
                  <p className="font-medium">{r.name}</p>
                  <div className="mt-1 h-1.5 rounded-full bg-[#F7F8F4]">
                    <div className="h-1.5 rounded-full bg-[#002D09]" style={{ width: `${Math.max(4, (r.count / max) * 100)}%` }} />
                  </div>
                </td>
                <td className="py-2 text-right font-semibold tabular-nums">{nf.format(r.count)}</td>
                <td className="py-2 text-right tabular-nums text-[#343233]/70">{nf.format(r.visitors)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </DashboardCard>
  );
}

export default async function AdminWebMetricsPage({ searchParams }: { searchParams: { range?: string } }) {
  await requireAdmin();
  const range = parseRange(searchParams.range);
  const m = await getWebMetrics(range);
  const maxDay = Math.max(1, ...m.daily.map((d) => d.visits));
  const empty = m.visits === 0 && m.businessViews === 0 && m.categoryClicks === 0;

  return (
    <>
      <DashboardCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold">
              <BarChart3 size={20} aria-hidden />
              Métricas de la versión web
            </h1>
            <p className="mt-1 text-sm text-[#343233]/60">
              Visitas a app.zertooeats.com. Son anónimas: no se guarda IP ni ningún dato de las personas. Días en hora de Aruba.
            </p>
          </div>
          <nav className="flex gap-1.5" aria-label="Período">
            {(Object.keys(RANGE_LABELS) as MetricsRange[]).map((r) => (
              <Link
                key={r}
                href={`/admin/web-metrics?range=${r}`}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                  r === range ? "bg-[#002D09] text-[#E7FF00]" : "bg-[#F7F8F4] text-[#343233] hover:bg-[#EEF1E4]"
                }`}
              >
                {RANGE_LABELS[r]}
              </Link>
            ))}
          </nav>
        </div>
      </DashboardCard>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Personas que visitaron" value={m.visitors} hint="Visitantes distintos" />
        <Stat label="Visitas" value={m.visits} hint="Entradas a la web" />
        <Stat label="Restaurantes vistos" value={m.businessViews} hint="Fichas abiertas" />
        <Stat label="Categorías elegidas" value={m.categoryClicks} hint="Toques en una categoría" />
      </div>

      {empty && (
        <DashboardCard>
          <p className="text-sm text-[#343233]/70">
            Todavía no hay visitas registradas en este período. Las métricas empiezan a contarse desde el día que se activó este panel.
          </p>
        </DashboardCard>
      )}

      {range !== "today" && m.daily.length > 0 && (
        <DashboardCard>
          <h2 className="mb-4 text-base font-semibold">Visitas por día</h2>
          <div className="flex h-36 items-end gap-1.5">
            {m.daily.map((d) => (
              <div key={d.day} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${formatDay(d.day)}: ${d.visits} visitas, ${d.visitors} personas`}>
                <span className="text-[10px] font-semibold tabular-nums text-[#343233]/60">{d.visits}</span>
                <div className="w-full rounded-t bg-[#002D09]" style={{ height: `${Math.max(3, (d.visits / maxDay) * 100)}px` }} />
                <span className="text-[10px] text-[#343233]/50">{formatDay(d.day)}</span>
              </div>
            ))}
          </div>
        </DashboardCard>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <RankTable
          title="Restaurantes más visitados"
          empty="Todavía nadie abrió la ficha de un restaurante."
          countLabel="Visitas"
          rows={m.businesses.map((b) => ({ key: b.slug, name: b.name, count: b.views, visitors: b.visitors }))}
        />
        <RankTable
          title="Categorías más elegidas"
          empty="Todavía nadie eligió una categoría."
          countLabel="Veces"
          rows={m.categories.map((c) => ({ key: c.category, name: c.label, count: c.count, visitors: c.visitors }))}
        />
      </div>
    </>
  );
}
