import { requirePagePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { stampNeedsPin } from "@/lib/loyalty-pin";
import { getEnabledModules } from "@/lib/modules";
import { REWARD_STATE_SELECT, rewardState } from "@/lib/loyalty-reward";
import LoyaltyView from "./loyalty-view";

export default async function LoyaltyPage() {
  const session = await requirePagePermission("LOYALTY");
  const tenant = await db.tenant.findUnique({
    where: { id: session.tenantId },
    select: {
      loyaltyEnabled: true,
      loyaltyVisitsNeeded: true,
      loyaltyReward: true,
      walletLogoUrl: true,
      loyaltyReceiptQr: true,
      loyaltyMinAmount: true,
      currency: true,
      slug: true,
      timezone: true,
      businessType: true,
      enabledModules: true,
      loyaltyRewardCodes: true,
      loyaltyRewardItem: true,
      loyaltyRewardDescription: true,
      loyaltyRewardImageUrl: true,
      loyaltyRewardStationId: true,
    },
  });
  const cards = await db.loyaltyCard.findMany({
    where: { tenantId: session.tenantId },
    orderBy: { stamps: "desc" },
  });

  const staffPinSet = await stampNeedsPin(session.tenantId);

  // El premio con código se canjea en Zertoo Orders: sin ese módulo no se ofrece.
  const hasOrders = Boolean(tenant && getEnabledModules(tenant).includes("ORDERS"));
  const stations = hasOrders
    ? await db.preparationStation.findMany({ where: { tenantId: session.tenantId }, select: { id: true, name: true }, orderBy: { name: "asc" } })
    : [];
  const rewards = await db.loyaltyReward.findMany({
    where: { tenantId: session.tenantId, expiresAt: { gt: new Date() } },
    orderBy: { expiresAt: "desc" },
    select: { cardId: true, ...REWARD_STATE_SELECT },
  });
  // Por tarjeta, cuándo vence su premio sin usar más próximo.
  const pending = Object.fromEntries(rewards.filter((r) => rewardState(r) === "available").map((r) => [r.cardId, r.expiresAt.toISOString()]));

  return (
    <LoyaltyView
      staffPinSet={staffPinSet}
      initialReceiptQr={tenant?.loyaltyReceiptQr ?? false}
      initialMinAmount={tenant?.loyaltyMinAmount ?? 0}
      currency={tenant?.currency ?? "USD"}
      initialEnabled={tenant?.loyaltyEnabled ?? false}
      initialVisitsNeeded={tenant?.loyaltyVisitsNeeded ?? 6}
      initialReward={tenant?.loyaltyReward ?? "Tu próxima visita es gratis"}
      initialWalletLogoUrl={tenant?.walletLogoUrl ?? null}
      slug={tenant?.slug ?? ""}
      initialCards={cards}
      pendingRewards={pending}
      timezone={tenant?.timezone ?? "America/Aruba"}
      rewardSettings={
        hasOrders
          ? {
              enabled: tenant?.loyaltyRewardCodes ?? false,
              name: tenant?.loyaltyRewardItem ?? "",
              description: tenant?.loyaltyRewardDescription ?? "",
              imageUrl: tenant?.loyaltyRewardImageUrl ?? null,
              stationId: tenant?.loyaltyRewardStationId ?? null,
            }
          : null
      }
      stations={stations}
    />
  );
}
