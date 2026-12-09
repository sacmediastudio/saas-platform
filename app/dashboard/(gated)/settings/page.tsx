import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { getEnabledModules } from "@/lib/modules";
import SettingsForm from "./settings-form";

export default async function SettingsPage() {
  const session = await requirePagePermission("SETTINGS");
  const [tenant, user] = await Promise.all([
    db.tenant.findUnique({ where: { id: session.tenantId } }),
    db.user.findUnique({ where: { id: session.userId } }),
  ]);
  if (!tenant || !user) redirect("/login");

  return (
    <SettingsForm
      accountEmail={user.email}
      pendingAccountEmail={user.pendingEmail}
      tenant={{
        name: tenant.name,
        slug: tenant.slug,
        // businessType nunca es "ORDERS" en la práctica — ese valor del
        // enum compartido solo existe como módulo activable, jamás como
        // tipo de negocio elegido en el signup.
        businessType: tenant.businessType as "RESTAURANT" | "SMALL_BUSINESS" | "SMARTLINK",
        logoUrl: tenant.logoUrl,
        heroImageUrl: tenant.heroImageUrl,
        heroTagline: tenant.heroTagline,
        menuShowPhotos: tenant.menuShowPhotos,
        contactEmail: tenant.contactEmail,
        contactPhone: tenant.contactPhone,
        address: tenant.address,
        alertLanguage: tenant.alertLanguage,
        currency: tenant.currency,
        secondaryCurrencyCode: tenant.secondaryCurrencyCode,
        secondaryCurrencyRate: tenant.secondaryCurrencyRate,
        tipsEnabled: tenant.tipsEnabled,
        tipPercents: tenant.tipPercents,
        timezone: tenant.timezone,
        themeBgColor: tenant.themeBgColor,
        themeTextColor: tenant.themeTextColor,
        buttonColor: tenant.buttonColor,
        buttonTextColor: tenant.buttonTextColor,
        menuCardColor: tenant.menuCardColor,
        menuPageTextColor: tenant.menuPageTextColor,
        nowEnabled: tenant.nowEnabled,
        nowCategory: tenant.nowCategory,
        nowSecondaryCategory: tenant.nowSecondaryCategory,
        nowPriceRange: tenant.nowPriceRange,
        googleMapsUrl: tenant.googleMapsUrl,
        nowReservationUrl: tenant.nowReservationUrl,
      }}
      enabledModules={getEnabledModules(tenant)}
    />
  );
}
