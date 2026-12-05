import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { authRoute } from "@/lib/api-route";
import { queueReelOptimization, reelOptimizationStatus } from "@/lib/reel-optimizer";

export const dynamic = "force-dynamic";

// GET — cuántos reels siguen sin convertir y si el servidor puede hacerlo.
export const GET = authRoute(async function GET() {
  await requireAdmin();
  const { pendingIds: _ids, ...status } = await reelOptimizationStatus();
  return NextResponse.json(status);
});

// POST — pone en la cola todos los reels sin convertir (los anteriores a
// esta función o los que fallaron). Los originales se conservan.
export const POST = authRoute(async function POST() {
  await requireAdmin();
  const before = await reelOptimizationStatus();
  if (!before.ffmpeg) return NextResponse.json({ error: "El servidor no tiene ffmpeg instalado." }, { status: 503 });
  before.pendingIds.forEach(queueReelOptimization);
  const { pendingIds: _ids, ...status } = await reelOptimizationStatus();
  return NextResponse.json(status, { status: 202 });
});
