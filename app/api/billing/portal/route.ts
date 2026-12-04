import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { authRoute } from "@/lib/api-route";

// POST /api/billing/portal — redirige al portal de facturación alojado
// por Stripe, donde el negocio puede cambiar su tarjeta, ver facturas
// pasadas, o cancelar su suscripción por su cuenta.
export const POST = authRoute(async function POST(req: NextRequest) {
  const session = await requirePermission("BILLING");

  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "La facturación todavía no está configurada en esta plataforma.", code: "billingNotConfigured" },
      { status: 503 }
    );
  }

  const subscription = await db.subscription.findUnique({ where: { tenantId: session.tenantId } });
  if (!subscription?.stripeCustomerId) {
    return NextResponse.json({ error: "Todavía no tienes una suscripción activa.", code: "noSubscription" }, { status: 400 });
  }

  const origin = req.headers.get("origin") || `https://${req.headers.get("host")}`;
  const stripe = getStripe();

  try {
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: subscription.stripeCustomerId,
      return_url: `${origin}/dashboard/billing`,
    });
    return NextResponse.json({ url: portalSession.url });
  } catch (err: any) {
    // El cliente guardado no existe en este ambiente de Stripe (ej. se
    // migró de test mode a modo Live) — en la práctica, no hay una
    // suscripción real acá aunque la base de datos tenga un ID viejo
    // guardado. No tiene sentido "autocorregir" creando un cliente
    // nuevo vacío para el portal — hay que suscribirse de nuevo.
    if (err?.code === "resource_missing") {
      return NextResponse.json(
        { error: "Todavía no tienes una suscripción activa — haz clic en \"Suscribirse\" primero.", code: "noSubscription" },
        { status: 400 }
      );
    }
    throw err;
  }
});
