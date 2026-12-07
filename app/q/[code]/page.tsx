import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { ensureTrialEndsAt, getBillingStatus } from "@/lib/billing-status";
import UnavailableMessage from "@/components/unavailable-message";
import ClaimView from "./claim-view";

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Dirección corta para que el QR del recibo tenga cuadros grandes.
export default async function ClaimPage({ params }: { params: { code: string } }) {
  const claim = await db.loyaltyClaim.findUnique({ where: { code: params.code.toUpperCase() }, include: { tenant: true } });
  if (!claim || claim.tenant.suspended || !claim.tenant.loyaltyEnabled) notFound();

  const subscription = await db.subscription.findUnique({ where: { tenantId: claim.tenantId } });
  const trialEndsAt = await ensureTrialEndsAt(db, claim.tenant);
  if (getBillingStatus({ trialEndsAt }, subscription) === "trial_expired") return <UnavailableMessage />;

  return <ClaimView code={claim.code} slug={claim.tenant.slug} />;
}
