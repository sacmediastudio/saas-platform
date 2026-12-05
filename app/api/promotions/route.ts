import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { authRoute } from "@/lib/api-route";
import { notifyFollowersInBackground } from "@/lib/follows";

const createSchema = z.object({
  kind: z.enum(["PROMO", "SPECIAL"]).default("PROMO"),
  title: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  imageUrl: z.string().url().optional(),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
});

export const GET = authRoute(async function GET() {
  const session = await requirePermission("PROMOTIONS");
  const promotions = await db.promotion.findMany({
    where: { tenantId: session.tenantId },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ promotions });
});

export const POST = authRoute(async function POST(req: NextRequest) {
  const session = await requirePermission("PROMOTIONS");
  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }

  const { startsAt, endsAt, ...rest } = parsed.data;
  const promotion = await db.promotion.create({
    data: {
      tenantId: session.tenantId,
      ...rest,
      startsAt: startsAt ? new Date(startsAt) : undefined,
      endsAt: endsAt ? new Date(endsAt) : undefined,
    },
  });

  notifyFollowersInBackground(promotion.id);

  return NextResponse.json({ promotion }, { status: 201 });
});
