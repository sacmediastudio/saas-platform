import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { getEnabledModules, type ModuleType } from "@/lib/modules";
import { removeModuleFromSubscription } from "@/lib/billing-modules";
import { authRoute } from "@/lib/api-route";

const schema = z.object({
  module: z.enum(["RESTAURANT", "SMALL_BUSINESS", "SMARTLINK", "ORDERS"]),
  enabled: z.boolean(),
});

// PATCH /api/tenant/modules — SOLO desactiva un módulo (o confirma un
// no-op si ya estaba activo). Activar un módulo nuevo ya NO es
// self-service — eso ahora pasa por /api/tenant/modules/request, y lo
// aprueba un admin a mano desde /admin/module-requests. Ver README
// para el porqué de este cambio (evitar altas impulsivas que después
// complican una baja parcial y arriesgan perder al cliente entero).
export const PATCH = authRoute(async function PATCH(req: NextRequest) {
  const session = await requirePermission("MODULES");
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }

  const tenant = await db.tenant.findUnique({ where: { id: session.tenantId } });
  if (!tenant) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const current = getEnabledModules(tenant as any);
  const target = parsed.data.module as ModuleType;

  if (parsed.data.enabled && !current.includes(target)) {
    return NextResponse.json(
      {
        error: "Activar un módulo nuevo requiere una solicitud — usa el botón 'Solicitar activación'.",
      },
      { status: 403 }
    );
  }

  let next: ModuleType[];
  if (parsed.data.enabled) {
    next = current; // ya estaba activo, no-op
  } else {
    // Orders no funciona sin el menú: se seguiría cobrando por nada.
    if (target === "RESTAURANT" && current.includes("ORDERS")) {
      return NextResponse.json(
        { error: "Para desactivar el Menú, primero desactiva Zertoo Orders.", code: "menuNeededByOrders" },
        { status: 400 }
      );
    }
    next = current.filter((m) => m !== target);
    if (next.length === 0) {
      return NextResponse.json({ error: "Necesitas al menos un módulo activo.", code: "lastModule" }, { status: 400 });
    }
    // Primero el cobro y después la base: si Stripe falla, el módulo sigue
    // activo y se avisa, en vez de quedar desactivado pero cobrándose.
    try {
      await removeModuleFromSubscription(tenant.id, target);
    } catch (err) {
      console.error("No se pudo quitar el módulo de la suscripción de Stripe:", err);
      return NextResponse.json(
        { error: "No se pudo quitar el módulo de tu cobro — no se desactivó nada.", code: "moduleBillingFailed" },
        { status: 502 }
      );
    }
  }

  const updated = await db.tenant.update({
    where: { id: tenant.id },
    data: {
      enabledModules: next,
      // Sin menú no se puede estar en Zertoo Eats (y con Eats encendido y
      // sin menú, Ajustes no dejaba guardar).
      ...(!parsed.data.enabled && target === "RESTAURANT" ? { nowEnabled: false } : {}),
    },
  });

  return NextResponse.json({ enabledModules: getEnabledModules(updated as any) });
});
