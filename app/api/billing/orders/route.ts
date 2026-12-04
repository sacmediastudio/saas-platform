import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { getBillableModules, getEnabledModules, modulePrice } from "@/lib/modules";
import { getStripe, getOrCreateStripeCustomer, isStripeConfigured, priceIdFor, isMissingGroupPrice } from "@/lib/stripe";
import {
  addItemChargingNow,
  enableModule,
  getLiveSubscription,
  hasModule,
  hasOpenSubscription,
} from "@/lib/billing-modules";
import { authRoute } from "@/lib/api-route";

// Activación self-service de Zertoo Orders desde Facturación.
//   GET  -> qué va a pasar y cuánto se cobra (para confirmarlo antes)
//   POST -> lo hace
//
// Casos:
//   checkout  sin suscripción en Stripe: página de pago de Stripe, igual
//             que al suscribirse a Menú. El webhook activa Orders.
//   charge    suscripción activa: se cobra ahora la parte proporcional a
//             la tarjeta guardada.
//   included  Orders ya está en la suscripción (o está en prueba en
//             Stripe): se activa sin cobro inmediato.

async function loadContext() {
  const session = await requirePermission("BILLING");

  const tenant = await db.tenant.findUnique({ where: { id: session.tenantId } });
  if (!tenant) return { error: "Negocio no encontrado", status: 404 } as const;

  const priceId = priceIdFor("ORDERS", tenant.groupDiscount);
  // Sin el Price de Orders NO se activa nada: antes que regalar el
  // módulo por una variable sin configurar, se avisa del error.
  if (!isStripeConfigured() || !priceId) {
    return { error: "La facturación de Orders todavía no está configurada.", code: "ordersBillingNotConfigured", status: 503 } as const;
  }

  const enabled = getEnabledModules(tenant as any);
  if (enabled.includes("ORDERS")) {
    return { error: "Zertoo Orders ya está activo.", code: "ordersAlreadyActive", status: 400 } as const;
  }
  if (!enabled.includes("RESTAURANT") || !tenant.nowEnabled) {
    return {
      error: "Para activar Orders primero necesitas tener Menú y Zertoo Eats activos.",
      code: "ordersNeedsMenuEats",
      status: 400,
    } as const;
  }

  const sub = await getLiveSubscription(tenant.id);
  if (sub && sub.status !== "active" && sub.status !== "trialing") {
    return {
      error: "Tienes un pago pendiente. Actualiza tu tarjeta en \"Ver facturas y método de pago\" y vuelve a intentarlo.",
      code: "paymentPending",
      status: 409,
    } as const;
  }

  if (!sub) {
    const saved = await db.subscription.findUnique({ where: { tenantId: tenant.id } });
    if (saved?.stripeCustomerId && (await hasOpenSubscription(saved.stripeCustomerId))) {
      return { error: "Ya tienes una suscripción, así que no se creó otra.", code: "alreadySubscribed", status: 409 } as const;
    }
  }

  const mode: "checkout" | "charge" | "included" = !sub
    ? "checkout"
    : hasModule(sub, "ORDERS") || sub.status === "trialing"
      ? "included"
      : "charge";

  return { tenant, enabled, sub, priceId, mode } as const;
}

export const GET = authRoute(async function GET() {
  const ctx = await loadContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error, code: ctx.code }, { status: ctx.status });

  let amountDueNow: number | null = null;
  if (ctx.mode === "charge" && ctx.sub) {
    // Vista previa de la factura proporcional, calculada por Stripe.
    const preview = await getStripe().invoices.retrieveUpcoming({
      customer: ctx.sub.customer as string,
      subscription: ctx.sub.id,
      subscription_items: [{ price: ctx.priceId, quantity: 1 }],
      subscription_proration_behavior: "always_invoice",
    });
    amountDueNow = preview.amount_due / 100;
  } else if (ctx.mode === "checkout") {
    amountDueNow = [...getBillableModules(ctx.enabled), "ORDERS" as const]
      .filter((m) => priceIdFor(m, ctx.tenant.groupDiscount))
      .reduce((sum, m) => sum + modulePrice(m, ctx.tenant.groupDiscount), 0);
  }

  const periodEnd = (ctx.sub as any)?.current_period_end;
  return NextResponse.json({
    mode: ctx.mode,
    amountDueNow,
    monthlyPrice: modulePrice("ORDERS", ctx.tenant.groupDiscount),
    renewsAt: typeof periodEnd === "number" ? new Date(periodEnd * 1000).toISOString() : null,
  });
});

export const POST = authRoute(async function POST(req: NextRequest) {
  const ctx = await loadContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error, code: ctx.code }, { status: ctx.status });
  const stripe = getStripe();
  const origin = req.headers.get("origin") || `https://${req.headers.get("host")}`;

  try {
    if (ctx.mode === "checkout") {
      if (isMissingGroupPrice(ctx.enabled, ctx.tenant.groupDiscount)) {
        return NextResponse.json(
          { error: "Tu precio especial todavía no está configurado. Escríbenos para activarlo.", code: "groupPriceMissing" },
          { status: 503 }
        );
      }
      const lineItems = [...getBillableModules(ctx.enabled), "ORDERS" as const]
        .map((m) => priceIdFor(m, ctx.tenant.groupDiscount))
        .filter((id): id is string => Boolean(id))
        .map((price) => ({ price, quantity: 1 }));
      const customerId = await getOrCreateStripeCustomer(ctx.tenant.id);
      const checkout = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        line_items: lineItems,
        success_url: `${origin}/dashboard/billing?checkout=success`,
        cancel_url: `${origin}/dashboard/billing?checkout=cancelled`,
        subscription_data: { metadata: { tenantId: ctx.tenant.id } },
        metadata: { tenantId: ctx.tenant.id },
      });
      return NextResponse.json({ url: checkout.url });
    }

    const sub = ctx.sub!;
    if (ctx.mode === "included") {
      // En prueba de Stripe se suma el ítem sin cobrar; si ya estaba, no se toca.
      if (!hasModule(sub, "ORDERS")) {
        await stripe.subscriptionItems.create({
          subscription: sub.id,
          price: ctx.priceId,
          quantity: 1,
          proration_behavior: "none",
        });
      }
      await enableModule(ctx.tenant.id, "ORDERS");
      return NextResponse.json({ activated: true });
    }

    // Si quedó un pago a medias de un intento anterior, se manda a esa
    // misma factura en vez de generar otra (evita dos cobros).
    if (sub.pending_update && sub.latest_invoice) {
      const open = await stripe.invoices.retrieve(sub.latest_invoice as string);
      if (open.status === "open" && open.hosted_invoice_url) {
        return NextResponse.json({ url: open.hosted_invoice_url });
      }
    }

    const result = await addItemChargingNow(sub, ctx.priceId);
    if (result.applied) {
      await enableModule(ctx.tenant.id, "ORDERS");
      return NextResponse.json({ activated: true });
    }
    if (result.paymentUrl) return NextResponse.json({ url: result.paymentUrl });
    return NextResponse.json(
      { error: "No se pudo completar el cobro. Actualiza tu tarjeta e inténtalo de nuevo.", code: "paymentIncomplete" },
      { status: 402 }
    );
  } catch (err: any) {
    console.error("No se pudo activar Orders:", err);
    return NextResponse.json(
      {
        error: "No se pudo procesar el pago. Revisa tu tarjeta en \"Ver facturas y método de pago\" o escríbenos.",
        code: "paymentError",
      },
      { status: 502 }
    );
  }
});
