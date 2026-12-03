import { redirect } from "next/navigation";
import { requireTenant } from "@/lib/auth";
import { db } from "@/lib/db";
import { getEnabledModules, moduleDashboardPath } from "@/lib/modules";

export default async function DashboardIndexPage() {
  const session = await requireTenant();
  const tenant = await db.tenant.findUnique({ where: { id: session.tenantId } });
  if (!tenant) redirect("/login");

  const modules = getEnabledModules(tenant);
  // Los restaurantes entran por Inicio; el resto, directo a su módulo.
  redirect(modules.includes("RESTAURANT") ? "/dashboard/home" : moduleDashboardPath(modules[0]));
}
