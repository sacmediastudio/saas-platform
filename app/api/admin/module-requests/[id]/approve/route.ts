import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { getEnabledModules, MODULE_LABELS, type ModuleType } from "@/lib/modules";
import { getStripe, isStripeConfigured, priceIdFor } from "@/lib/stripe";
import { addItemChargingNow, getLiveSubscription, hasModule } from "@/lib/billing-modules";
import { authRoute } from "@/lib/api-route";

// POST /api/admin/module-requests/[id]/approve — activa el módulo de
// verdad para ese negocio. (Orders ya se activa solo desde Facturación;
// esto queda para las solicitudes manuales.)
//
// Si el negocio YA paga una suscripción de Stripe, se suma el módulo y
// se cobra en el momento la parte proporcional (ver lib/billing-modules).
// El módulo solo se activa si ese cobro se confirma; si falla, no se
// activa nada y la solicitud queda marcada para darle seguimiento.
//
// Si el negocio todavía está en trial (sin suscripción de Stripe), se
// activa sin cobro y se factura cuando pase por checkout.
export const POST = authRoute(async function POST(_req: Request, { params }: { params: { id: string } }) {
  await requireAdmin();

  const request = await db.moduleActivationRequest.findUnique({ where: { id: params.id } });
  if (!request) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  if (request.status !== "pending") {
    return NextResponse.json({ error: "Esta solicitud ya fue resuelta." }, { status: 400 });
  }

  const tenant = await db.tenant.findUnique({ where: { id: request.tenantId } });
  if (!tenant) return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 });

  const target = request.module as ModuleType;
  const current = getEnabledModules(tenant as any);

  const subscription = await db.subscription.findUnique({ where: { tenantId: tenant.id } });

  // Si ya paga de verdad, el cobro inmediato pasa ANTES de activar nada.
  if (isStripeConfigured() && subscription?.stripeSubscriptionId) {
    const priceId = priceIdFor(target, tenant.groupDiscount);
    if (!priceId) {
      return NextResponse.json(
        { error: `Falta configurar el precio de ${MODULE_LABELS[target]} en Stripe — no se activó nada.` },
        { status: 503 }
      );
    }

    try {
      const live = await getLiveSubscription(tenant.id);
      if (live && !hasModule(live, target)) {
        const result = await addItemChargingNow(live, priceId);
        if (!result.applied) {
          // Anular la factura descarta el cambio pendiente: no queda nada colgado en Stripe.
          if (result.invoiceId) await getStripe().invoices.voidInvoice(result.invoiceId).catch(() => {});
          await db.moduleActivationRequest.update({
            where: { id: request.id },
            data: { status: "payment_failed", resolvedAt: new Date() },
          });
          return NextResponse.json(
            { error: "El cobro inmediato no se pudo confirmar — el módulo no se activó." },
            { status: 402 }
          );
        }
      }
    } catch (err) {
      console.error("No se pudo cobrar/activar el módulo:", err);
      await db.moduleActivationRequest.update({
        where: { id: request.id },
        data: { status: "payment_failed", resolvedAt: new Date() },
      });
      return NextResponse.json({ error: "No se pudo procesar el cobro — el módulo no se activó." }, { status: 502 });
    }
  }

  // El cobro (si correspondía) ya se confirmó — recién ahora se activa de verdad.
  const next = current.includes(target) ? current : [...current, target];

  if (target === "RESTAURANT" && !current.includes("RESTAURANT")) {
    const existingCategory = await db.menuCategory.findFirst({ where: { tenantId: tenant.id } });
    if (!existingCategory) {
      await db.menuCategory.create({ data: { tenantId: tenant.id, name: "Platos principales" } });
    }
  }

  await db.tenant.update({ where: { id: tenant.id }, data: { enabledModules: next } });

  const updatedRequest = await db.moduleActivationRequest.update({
    where: { id: request.id },
    data: { status: "approved", resolvedAt: new Date() },
  });

  return NextResponse.json({ request: updatedRequest });
});
