import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { getStripe, getOrCreateStripeCustomer, isStripeConfigured, priceIdFor, isMissingGroupPrice } from "@/lib/stripe";
import { getBillableModules, getEnabledModules } from "@/lib/modules";
import { hasOpenSubscription } from "@/lib/billing-modules";
import { authRoute } from "@/lib/api-route";

// POST /api/billing/checkout — arma el checkout con un line item por
// cada módulo que el negocio tiene activo AHORA MISMO (Menú, Citas,
// Smartlink, o cualquier combinación) y redirige a la página de pago
// alojada por Stripe.
export const POST = authRoute(async function POST(req: NextRequest) {
  const session = await requirePermission("BILLING");

  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "La facturación todavía no está configurada en esta plataforma.", code: "billingNotConfigured" },
      { status: 503 }
    );
  }

  const tenant = await db.tenant.findUnique({ where: { id: session.tenantId } });
  if (!tenant) return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 });

  const enabledModules = getBillableModules(getEnabledModules(tenant));
  if (isMissingGroupPrice(enabledModules, tenant.groupDiscount)) {
    return NextResponse.json(
      { error: "Tu precio especial todavía no está configurado. Escríbenos para activarlo.", code: "groupPriceMissing" },
      { status: 503 }
    );
  }
  const lineItems = enabledModules
    .map((m) => priceIdFor(m, tenant.groupDiscount))
    .filter((priceId): priceId is string => Boolean(priceId))
    .map((priceId) => ({ price: priceId, quantity: 1 }));

  if (lineItems.length === 0) {
    return NextResponse.json(
      { error: "No hay módulos activos para facturar.", code: "noBillableModules" },
      { status: 400 }
    );
  }

  const origin = req.headers.get("origin") || `https://${req.headers.get("host")}`;

  try {
    const customerId = await getOrCreateStripeCustomer(tenant.id);
    if (await hasOpenSubscription(customerId)) {
      return NextResponse.json(
        { error: "Ya tienes una suscripción, así que no se creó otra.", code: "alreadySubscribed" },
        { status: 409 }
      );
    }

    const checkoutSession = await getStripe().checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: lineItems,
      success_url: `${origin}/dashboard/billing?checkout=success`,
      cancel_url: `${origin}/dashboard/billing?checkout=cancelled`,
      subscription_data: {
        metadata: { tenantId: tenant.id },
      },
      metadata: { tenantId: tenant.id },
    });

    return NextResponse.json({ url: checkoutSession.url });
  } catch (err) {
    console.error("No se pudo abrir la página de pago:", err);
    return NextResponse.json(
      { error: "No se pudo abrir la página de pago.", code: "paymentPageFailed" },
      { status: 502 }
    );
  }
});
