import type Stripe from "stripe";
import { db } from "./db";
import { getStripe, isStripeConfigured, moduleForPriceId, priceIdFor, GROUP_PRICE_ID_BY_MODULE } from "./stripe";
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

const OPEN_STATUSES: Stripe.Subscription.Status[] = ["active", "trialing", "past_due", "unpaid", "paused"];

/**
 * ¿Este cliente ya tiene una suscripción en Stripe? Se pregunta antes de abrir
 * la página de pago: si el aviso de Stripe (webhook) se demora, nuestra base
 * todavía no la conoce y se terminaría cobrando dos veces.
 */
export async function hasOpenSubscription(customerId: string): Promise<boolean> {
  try {
    const list = await getStripe().subscriptions.list({ customer: customerId, status: "all", limit: 20 });
    return list.data.some((s) => OPEN_STATUSES.includes(s.status));
  } catch (err: any) {
    // ID viejo de otro ambiente de Stripe (test ↔ live): ahí no hay nada.
    if (err?.code === "resource_missing") return false;
    throw err;
  }
}

/**
 * ¿La suscripción ya cobra este módulo? Cuenta el precio normal y el
 * multi-restaurante, para no sumar el mismo módulo dos veces.
 */
export function hasModule(sub: Stripe.Subscription, module: ModuleType): boolean {
  return sub.items.data.some((i) => moduleForPriceId(i.price.id) === module);
}

export type PriceSwap = {
  /** Ítems de la suscripción que hay que pasar al otro precio. */
  changes: { id: string; price: string; quantity: number; module: ModuleType }[];
  /** Módulos que no se pueden cambiar porque falta configurar su Price. */
  missingPrice: ModuleType[];
};

/** Qué hay que cambiar en la suscripción al prender o apagar el precio multi-restaurante. */
export function planPriceSwap(sub: Stripe.Subscription, groupDiscount: boolean): PriceSwap {
  const swap: PriceSwap = { changes: [], missingPrice: [] };
  for (const item of sub.items.data) {
    const module = moduleForPriceId(item.price.id);
    if (!module || !(module in GROUP_PRICE_ID_BY_MODULE)) continue;
    const target = priceIdFor(module, groupDiscount);
    if (!target) swap.missingPrice.push(module);
    else if (target !== item.price.id) {
      swap.changes.push({ id: item.id, price: target, quantity: item.quantity ?? 1, module });
    }
  }
  return swap;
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

/**
 * Quita un módulo de lo que Stripe cobra, sin crédito prorrateado: lo ya
 * pagado no se devuelve y la próxima factura sale sin él. Si no hay una
 * suscripción vigente no hace nada. Si Stripe falla, lanza el error para
 * que no se desactive algo que se seguiría cobrando.
 */
export async function removeModuleFromSubscription(tenantId: string, module: ModuleType): Promise<void> {
  if (!isStripeConfigured()) return;
  const live = await getLiveSubscription(tenantId);
  if (!live) return;

  const saved = await db.subscription.findUnique({ where: { tenantId }, include: { items: true } });
  const savedItemId = saved?.items.find((i) => i.module === module)?.stripeItemId;
  const items = live.items.data.filter((i) => i.id === savedItemId || moduleForPriceId(i.price.id) === module);

  // La tabla de ítems no se toca acá: el .del() dispara el webhook
  // customer.subscription.updated, que la reconstruye desde Stripe.
  for (const item of items) {
    await getStripe().subscriptionItems.del(item.id, { proration_behavior: "none" });
  }
}

/** Prende el módulo en el negocio (no toca Stripe). Se puede llamar varias veces sin efecto extra. */
export async function enableModule(tenantId: string, module: ModuleType): Promise<void> {
  const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) return;
  const current = getEnabledModules(tenant as any);
  if (current.includes(module)) return;
  await db.tenant.update({ where: { id: tenantId }, data: { enabledModules: [...current, module] } });
}
