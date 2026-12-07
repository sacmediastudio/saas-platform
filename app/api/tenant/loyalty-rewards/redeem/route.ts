import { NextRequest } from "next/server";
import { handleRewardRedeem } from "@/lib/loyalty-reward-routes";
import { orderPaymentOptions } from "@/lib/order-payments";

// POST /api/tenant/loyalty-rewards/redeem — usa el código y pone el premio en la cuenta.
export const OPTIONS = orderPaymentOptions;

export async function POST(req: NextRequest) {
  return handleRewardRedeem(req);
}
