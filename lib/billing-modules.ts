import type Stripe from "stripe";
import { db } from "./db";
import { getStripe } from "./stripe";
import { getEnabledModules, type ModuleType } from "./modules";

// Sumar un módulo de pago a un negocio. Lo usan la activación
// self-service desde Facturación, la aprobación manual del admin y el
// webhook de Stripe.

/** La suscripción del negocio tal como está HOY en Stripe, o null si no tiene una vigente. */
export async function getLiveSubscription(tenantId: string): Promise<Stripe.Subscription | null> {
  const row = await db.subscription.findUnique({ where: { tenantId } });
  if (!row?.stripeSubscriptionId) return null;
  try {
    const sub = await getStripe().subscriptions.retrieve(row.stripeSubscriptionId);
    if (sub.status === "canceled" || sub.status === "incomplete_expired") return null;
    return sub;
  } catch (err: any) {
    // ID viejo de otro ambiente de Stripe (test ↔ live): no hay suscripción real.
    if (err?.code === "resource_missing") return null;
    throw err;
  }
}

export function hasPrice(sub: Stripe.Subscription, priceId: string): boolean {
  return sub.items.data.some((i) => i.price.id === priceId);
}

export type AddItemResult =
  | { applied: true }
  | { applied: false; invoiceId: string | null; paymentUrl: string | null };

/**
 * Agrega un módulo a una suscripción activa y cobra EN EL MOMENTO la
 * parte proporcional hasta la próxima renovación.
 *
 * Con payment_behavior "pending_if_incomplete", Stripe intenta el cobro
 * en la misma llamada y solo aplica el cambio si el pago entra. Si no
 * entra (tarjeta rechazada o que pide verificación), la suscripción
 * queda como estaba y devolvemos la página de pago de esa factura. Así
 * no quedan ítems ni cargos sueltos que limpiar a mano.
 */
export async function addItemChargingNow(sub: Stripe.Subscription, priceId: string): Promise<AddItemResult> {
  const updated = await getStripe().subscriptions.update(sub.id, {
    items: [{ price: priceId, quantity: 1 }],
    proration_behavior: "always_invoice",
    payment_behavior: "pending_if_incomplete",
    expand: ["latest_invoice"],
  });

  if (!updated.pending_update) return { applied: true };

  const invoice = updated.latest_invoice as Stripe.Invoice | null;
  return { applied: false, invoiceId: invoice?.id ?? null, paymentUrl: invoice?.hosted_invoice_url ?? null };
}

/** Prende el módulo en el negocio (no toca Stripe). Se puede llamar varias veces sin efecto extra. */
export async function enableModule(tenantId: string, module: ModuleType): Promise<void> {
  const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) return;
  const current = getEnabledModules(tenant as any);
  if (current.includes(module)) return;
  await db.tenant.update({ where: { id: tenantId }, data: { enabledModules: [...current, module] } });
}
