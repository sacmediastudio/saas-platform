import { requirePagePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { stampNeedsPin } from "@/lib/loyalty-pin";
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
    },
  });
  const cards = await db.loyaltyCard.findMany({
    where: { tenantId: session.tenantId },
    orderBy: { stamps: "desc" },
  });

  const staffPinSet = await stampNeedsPin(session.tenantId);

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
    />
  );
}
