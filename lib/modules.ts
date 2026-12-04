import { db } from "./db";

export type ModuleType = "RESTAURANT" | "SMALL_BUSINESS" | "SMARTLINK" | "ORDERS";

export const MODULE_ORDER: ModuleType[] = ["RESTAURANT", "SMALL_BUSINESS", "SMARTLINK", "ORDERS"];

export const MODULE_LABELS: Record<ModuleType, string> = {
  RESTAURANT: "Menú",
  SMALL_BUSINESS: "Citas",
  SMARTLINK: "Smartlink",
  ORDERS: "Orders",
};

export const MODULE_DESCRIPTIONS: Record<ModuleType, string> = {
  RESTAURANT: "Menú digital con fotos, categorías y platos destacados.",
  SMALL_BUSINESS: "Agenda de citas, reservas online y bloqueo de horarios.",
  SMARTLINK: "Un perfil con todos tus enlaces, listo para compartir.",
  ORDERS: "Centraliza, acepta e imprime todos tus pedidos en un solo lugar.",
};

// Precio mensual (USD) de cada módulo — se muestra en la landing y en
// /dashboard/billing. El cobro real se hace en Stripe (Price ids en
// STRIPE_PRICE_RESTAURANT/SMALL_BUSINESS/SMARTLINK/ORDERS) — si cambias
// el precio acá, también hay que actualizarlo en Stripe para que coincida.
export const MODULE_PRICES: Record<ModuleType, number> = {
  SMARTLINK: 12.9,
  SMALL_BUSINESS: 29.9,
  RESTAURANT: 39.9,
  ORDERS: 49.9,
};

// Precio multi-restaurante: lo paga cada restaurante adicional de un
// mismo dueño. El admin lo activa negocio por negocio. En Stripe son
// los Price STRIPE_PRICE_RESTAURANT_GROUP y STRIPE_PRICE_ORDERS_GROUP.
export const GROUP_MODULE_PRICES: Partial<Record<ModuleType, number>> = {
  RESTAURANT: 29.9,
  ORDERS: 34.9,
};

/** Lo que paga al mes ESTE negocio por un módulo. */
export function modulePrice(m: ModuleType, groupDiscount: boolean): number {
  return (groupDiscount ? GROUP_MODULE_PRICES[m] : undefined) ?? MODULE_PRICES[m];
}

/**
 * Qué módulos tiene activos un negocio. Si `enabledModules` está vacío
 * (cuentas creadas antes de este cambio), cae de vuelta a su
 * `businessType` original — así ninguna cuenta existente se queda sin
 * acceso a lo que ya tenía por no haber corrido una migración de datos.
 */
export function getEnabledModules(tenant: {
  businessType: ModuleType;
  enabledModules: ModuleType[];
}): ModuleType[] {
  if (tenant.enabledModules && tenant.enabledModules.length > 0) return tenant.enabledModules;
  return [tenant.businessType];
}

/**
 * Los módulos que se cobran. Smartlink es gratis con cualquier cuenta: si el
 * negocio tiene otro módulo, no se suma al cobro. (Las cuentas antiguas que
 * solo tienen Smartlink quedan como estaban.)
 */
export function getBillableModules(enabled: ModuleType[]): ModuleType[] {
  const paid = enabled.filter((m) => m !== "SMARTLINK");
  return paid.length > 0 ? paid : enabled;
}

/**
 * Igual que requirePermission() en lib/auth.ts, pero para el candado de
 * módulo pago en vez de un permiso de staff — evita que un negocio sin
 * Orders activo llegue a las rutas de Estaciones/Impresoras/Category
 * Routing por API directa, aunque el frontend ya esconda esas pantallas.
 */
export async function requireModuleEnabled(tenantId: string, module: ModuleType): Promise<void> {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { businessType: true, enabledModules: true },
  });
  if (!tenant || !getEnabledModules(tenant).includes(module)) {
    throw new Response(JSON.stringify({ error: `Este negocio no tiene el módulo ${MODULE_LABELS[module]} activo.` }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
}

export function moduleDashboardPath(m: ModuleType): string {
  if (m === "RESTAURANT") return "/dashboard/menu";
  if (m === "SMALL_BUSINESS") return "/dashboard/bookings";
  return "/dashboard/smartlink";
}

export function modulePublicPrefix(m: ModuleType): "menu" | "book" | "link" {
  if (m === "RESTAURANT") return "menu";
  if (m === "SMALL_BUSINESS") return "book";
  return "link";
}
