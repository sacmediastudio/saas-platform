import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { invalidLink, linkProblem } from "@/lib/smartlink-links";
import { authRoute } from "@/lib/api-route";

const TYPES = [
  "WEBSITE",
  "WHATSAPP",
  "PHONE",
  "INSTAGRAM",
  "FACEBOOK",
  "TIKTOK",
  "TWITTER",
  "YOUTUBE",
  "LINKEDIN",
  "MAPS",
  "VCARD",
  "APP_STORE",
  "PLAY_STORE",
  "CUSTOM",
] as const;

const createSchema = z.object({
  type: z.enum(TYPES),
  label: z.string().trim().min(1),
  value: z.string().trim().optional(),
});

export const GET = authRoute(async function GET() {
  const session = await requirePermission("SMARTLINK");
  const items = await db.smartLinkItem.findMany({
    where: { tenantId: session.tenantId },
    orderBy: { sortOrder: "asc" },
  });
  return NextResponse.json({ items });
});

export const POST = authRoute(async function POST(req: NextRequest) {
  const session = await requirePermission("SMARTLINK");
  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const problem = linkProblem(parsed.data.type, parsed.data.value ?? "");
  if (problem) return NextResponse.json(invalidLink(problem), { status: 400 });

  // Después del último: contar repetiría la posición si antes se borró alguno.
  const last = await db.smartLinkItem.aggregate({
    where: { tenantId: session.tenantId },
    _max: { sortOrder: true },
  });

  const item = await db.smartLinkItem.create({
    data: { tenantId: session.tenantId, sortOrder: (last._max.sortOrder ?? -1) + 1, ...parsed.data },
  });

  return NextResponse.json({ item }, { status: 201 });
});
