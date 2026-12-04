import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { upsertCustomer } from "@/lib/customers";
import { rateLimit, getClientIp } from "@/lib/rate-limit";
import { authRoute } from "@/lib/api-route";

const createSchema = z.object({
  tenantSlug: z.string(),
  reviewerName: z.string().min(1),
  customerEmail: z.string().email().optional(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().optional(),
  source: z.enum(["qr", "booking", "manual"]).default("qr"),
});

// GET /api/reviews — reseñas del tenant autenticado, para el panel de
// moderación del dashboard.
export const GET = authRoute(async function GET() {
  const session = await requirePermission("REVIEWS");
  const reviews = await db.review.findMany({
    where: { tenantId: session.tenantId },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ reviews });
});

// POST /api/reviews — endpoint público: cualquier cliente final puede
// dejar una reseña sin autenticarse, identificando el negocio por slug.
export async function POST(req: NextRequest) {
  const { allowed, retryAfterSeconds } = rateLimit(`reviews:${getClientIp(req)}`, 10, 60 * 60_000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Demasiadas solicitudes. Intenta de nuevo en un rato." },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
    );
  }

  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { tenantSlug, ...data } = parsed.data;
  const tenant = await db.tenant.findUnique({ where: { slug: tenantSlug } });
  if (!tenant) {
    return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 });
  }

  const review = await db.review.create({
    data: {
      tenantId: tenant.id,
      status: "PUBLISHED", // se puede cambiar a "requiere aprobación" por plan
      ...data,
    },
  });

  // El correo es opcional en una reseña (no queremos ponerle fricción a
  // dejar una reseña) — solo alimentamos el CRM si sí lo dieron.
  if (data.customerEmail) {
    await upsertCustomer({
      tenantId: tenant.id,
      email: data.customerEmail,
      name: data.reviewerName,
      source: "review",
    });
  }

  return NextResponse.json({ review }, { status: 201 });
}
