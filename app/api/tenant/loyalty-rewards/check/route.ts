import { NextRequest } from "next/server";
import { handleRewardCheck } from "@/lib/loyalty-reward-routes";
import { orderPaymentOptions } from "@/lib/order-payments";

// POST /api/tenant/loyalty-rewards/check — la caja revisa un código sin usarlo.
export const OPTIONS = orderPaymentOptions;

export async function POST(req: NextRequest) {
  return handleRewardCheck(req);
}
