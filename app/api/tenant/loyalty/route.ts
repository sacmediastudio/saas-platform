import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { authRoute } from "@/lib/api-route";

export const GET = authRoute(async function GET() {
  const session = await requirePermission("LOYALTY");

  const [tenant, cards] = await Promise.all([
    db.tenant.findUnique({
      where: { id: session.tenantId },
      select: { loyaltyEnabled: true, loyaltyVisitsNeeded: true, loyaltyReward: true, walletLogoUrl: true, loyaltyReceiptQr: true, loyaltyMinAmount: true },
    }),
    db.loyaltyCard.findMany({
      where: { tenantId: session.tenantId },
      orderBy: { stamps: "desc" },
    }),
  ]);

  return NextResponse.json({
    enabled: tenant?.loyaltyEnabled ?? false,
    visitsNeeded: tenant?.loyaltyVisitsNeeded ?? 6,
    reward: tenant?.loyaltyReward ?? "Tu próxima visita es gratis",
    walletLogoUrl: tenant?.walletLogoUrl ?? null,
    receiptQr: tenant?.loyaltyReceiptQr ?? false,
    minAmount: tenant?.loyaltyMinAmount ?? 0,
    cards,
  });
});

const schema = z.object({
  enabled: z.boolean(),
  visitsNeeded: z.number().int().min(2).max(50),
  reward: z.string().min(1).max(200),
  walletLogoUrl: z.string().nullable().optional(),
  receiptQr: z.boolean().optional(),
  minAmount: z.number().min(0).max(100000).optional(),
});

export const PUT = authRoute(async function PUT(req: NextRequest) {
  const session = await requirePermission("LOYALTY");
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }

  await db.tenant.update({
    where: { id: session.tenantId },
    data: {
      loyaltyEnabled: parsed.data.enabled,
      loyaltyVisitsNeeded: parsed.data.visitsNeeded,
      loyaltyReward: parsed.data.reward,
      walletLogoUrl: parsed.data.walletLogoUrl,
      loyaltyReceiptQr: parsed.data.receiptQr,
      loyaltyMinAmount: parsed.data.minAmount,
    },
  });

  return NextResponse.json({ ok: true });
});
