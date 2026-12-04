import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-auth";
import { logAdminActivity } from "@/lib/admin-log";
import { getEnabledModules, MODULE_LABELS, type ModuleType } from "@/lib/modules";
import { getStripe, isStripeConfigured, priceIdFor } from "@/lib/stripe";
import { getLiveSubscription, hasModule, planPriceSwap } from "@/lib/billing-modules";
import { authRoute } from "@/lib/api-route";

const schema = z.object({ enabled: z.boolean() });

const DISCOUNTABLE: ModuleType[] = ["RESTAURANT", "ORDERS"];

// POST /api/admin/tenants/[id]/group-discount — prende o apaga el
// precio multi-restaurante de un negocio.
//
// Si ya tiene suscripción en Stripe, se le cambia el precio ahí con
// proration_behavior "none": no hay cobro ni crédito en el momento, el
// precio nuevo rige desde la próxima renovación. Primero Stripe y
// después la base: si Stripe falla, no cambia nada y lo que ve el
// cliente sigue igual a lo que se le cobra.
export const POST = authRoute(async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await requireAdmin();
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  const { enabled } = parsed.data;

  const tenant = await db.tenant.findUnique({ where: { id: params.id } });
  if (!tenant) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  let message = "Listo.";

  if (isStripeConfigured()) {
    // Para prenderlo tienen que existir los dos precios, así el negocio
    // nunca queda con un descuento que no se puede cobrar.
    if (enabled && DISCOUNTABLE.some((m) => !priceIdFor(m, true))) {
      return NextResponse.json(
        { error: "Faltan STRIPE_PRICE_RESTAURANT_GROUP o STRIPE_PRICE_ORDERS_GROUP en Railway. No se cambió nada." },
        { status: 503 }
      );
    }

    try {
      const live = await getLiveSubscription(tenant.id);
      if (!live) {
        message = "No tiene suscripción en Stripe: se usará este precio cuando se suscriba.";
      } else if (live.pending_update) {
        return NextResponse.json(
          { error: "Tiene un cobro pendiente de completar en Stripe. Resuélvelo y vuelve a intentarlo. No se cambió nada." },
          { status: 409 }
        );
      } else {
        const swap = planPriceSwap(live, enabled);
        if (swap.missingPrice.length > 0) {
          return NextResponse.json(
            { error: "Falta configurar un precio en Railway. No se cambió nada." },
            { status: 503 }
          );
        }
        if (swap.changes.length > 0) {
          await getStripe().subscriptions.update(live.id, {
            items: swap.changes.map(({ id, price, quantity }) => ({ id, price, quantity })),
            proration_behavior: "none",
          });
          message = `Precio cambiado en Stripe (${swap.changes.map((c) => MODULE_LABELS[c.module]).join(" y ")}). Rige desde la próxima renovación, sin cobro hoy.`;
        } else {
          message = "No hubo precios que cambiar en Stripe.";
        }
        // Un módulo activo que no aparece en la suscripción (por ejemplo,
        // creado a mano con otro precio) no se pudo cambiar: hay que verlo.
        const notFound = getEnabledModules(tenant as any).filter(
          (m) => DISCOUNTABLE.includes(m) && !hasModule(live, m)
        );
        if (notFound.length > 0) {
          message += ` Ojo: ${notFound.map((m) => MODULE_LABELS[m]).join(" y ")} no aparece en su suscripción con un precio conocido. Revísalo en Stripe.`;
        }
      }
    } catch (err) {
      console.error("No se pudo cambiar el precio multi-restaurante en Stripe:", err);
      return NextResponse.json(
        { error: "Stripe dio un error. No se cambió nada. Reintenta o revísalo en Stripe." },
        { status: 502 }
      );
    }
  }

  await db.tenant.update({ where: { id: tenant.id }, data: { groupDiscount: enabled } });

  await logAdminActivity({
    adminEmail: admin.email,
    action: "GROUP_DISCOUNT",
    tenantId: tenant.id,
    tenantName: tenant.name,
    details: `${enabled ? "activado" : "desactivado"} · ${message}`,
  });

  return NextResponse.json({ groupDiscount: enabled, message });
});
