import { redirect } from "next/navigation";
import { requireTenant } from "@/lib/auth";
import { db } from "@/lib/db";
import { getEnabledModules } from "@/lib/modules";
import { getDateLabelInTz } from "@/lib/timezone";
import { historyRange, loadSalesHistory } from "@/lib/sales-history";
import SalesView from "./sales-view";

// Solo el dueño: son los ingresos del negocio. En la app, Ventas también pide
// el código de administrador.
export default async function SalesPage({ searchParams }: { searchParams: { from?: string; to?: string } }) {
  const session = await requireTenant();
  if (session.role !== "OWNER") redirect("/dashboard");

  const tenant = await db.tenant.findUnique({
    where: { id: session.tenantId },
    select: { timezone: true, currency: true, businessType: true, enabledModules: true },
  });
  if (!tenant || !getEnabledModules(tenant).includes("ORDERS")) redirect("/dashboard");

  const today = getDateLabelInTz(new Date(), tenant.timezone);
  const { from, to } = historyRange(searchParams.from, searchParams.to, today);
  const history = await loadSalesHistory(session.tenantId, from, to, tenant.timezone);

  return <SalesView from={from} to={to} today={today} history={history} currency={tenant.currency} timeZone={tenant.timezone} />;
}
