"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Image as ImageIcon, Check } from "lucide-react";
import { SUPPORTED_CURRENCIES } from "@/lib/currency";
import { TIMEZONES } from "@/lib/timezone";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { uploadImage } from "@/lib/upload-image";
import { serverErrorText } from "@/lib/server-error-text";
import type { ModuleType } from "@/lib/modules";
import DashboardCard from "@/components/dashboard-card";
import BusinessHoursEditor from "@/components/business-hours-editor";
import AccountEmailSection from "@/components/account-email-section";
import PageHeader from "@/components/page-header";
import { Button, FileButton, focusRing } from "@/components/button";
import Field, { Checkbox, Input, Select, Textarea } from "@/components/field";

interface TenantData {
  name: string;
  slug: string;
  businessType: "RESTAURANT" | "SMALL_BUSINESS" | "SMARTLINK";
  logoUrl: string | null;
  heroImageUrl: string | null;
  heroTagline: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
  alertLanguage: string;
  currency: string;
  secondaryCurrencyCode: string | null;
  secondaryCurrencyRate: number | null;
  tipsEnabled: boolean;
  tipPercents: number[];
  timezone: string;
  themeBgColor: string;
  themeTextColor: string;
  buttonColor: string;
  buttonTextColor: string;
  menuCardColor: string;
  menuPageTextColor: string;
  menuShowPhotos: boolean;
  nowEnabled: boolean;
  nowCategory: string | null;
  nowSecondaryCategory: string | null;
  nowPriceRange: string | null;
  googleMapsUrl: string | null;
  nowReservationUrl: string | null;
}

export default function SettingsForm({
  tenant,
  enabledModules,
  accountEmail,
  pendingAccountEmail,
}: {
  tenant: TenantData;
  enabledModules: ModuleType[];
  accountEmail: string;
  pendingAccountEmail: string | null;
}) {
  const { t } = useDashboardLang();
  const router = useRouter();
  const [form, setForm] = useState(tenant);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<"logo" | "hero" | null>(null);
  // Los porcentajes de propina se escriben separados por comas ("10, 15, 20").
  const [tipText, setTipText] = useState(tenant.tipPercents.join(", "));

  function changeTipPercents(value: string) {
    setTipText(value);
    const parsed = value
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(Number);
    // Mientras lo escribido no sea válido se manda vacío y el servidor lo rechaza con un aviso.
    const valid = parsed.length > 0 && parsed.every((n) => Number.isInteger(n) && n >= 1 && n <= 100);
    setForm((f) => ({ ...f, tipPercents: valid ? parsed : [] }));
  }

  // El horario se carga después de abrir la página y empuja lo que tiene
  // debajo: si se llegó con un enlace a una sección, hay que volver a ella.
  function scrollToHashSection() {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }

  async function handleImageUpload(field: "logoUrl" | "heroImageUrl", file: File) {
    setUploading(field === "logoUrl" ? "logo" : "hero");
    try {
      const publicUrl = await uploadImage(file, field === "logoUrl" ? 200 : 1600);
      setForm((f) => ({ ...f, [field]: publicUrl }));
    } catch {
      setError(t.settingsForm.imageUploadFailed);
    } finally {
      setUploading(null);
    }
  }

  async function handleSave() {
    setError(null);
    if (form.nowEnabled && !form.nowCategory) {
      setError(t.settingsForm.chooseEatsCategory);
      return;
    }
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch("/api/tenant/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        setError(await serverErrorText(res, t.serverErrors, t.settingsForm.genericSaveError));
        setSaving(false);
        return;
      }
      setSaved(true);
      router.refresh(); // el nombre del negocio se usa en el sidebar
      setTimeout(() => setSaved(false), 2500);
    } catch {
      setError(t.settingsForm.genericError);
    } finally {
      setSaving(false);
    }
  }

  const heroLabel =
    form.businessType === "SMARTLINK" ? t.settingsForm.heroLabelSmartlink : t.settingsForm.heroLabelRestaurant;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t.settings.title} subtitle={t.settings.subtitle} />

      <DashboardCard>
      <AccountEmailSection initialEmail={accountEmail} initialPendingEmail={pendingAccountEmail} />

      <Section title={t.settingsForm.profileSection}>
        <Field label={t.settingsForm.businessName}>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>

        <ImageField
          label="Logo"
          value={form.logoUrl}
          uploading={uploading === "logo"}
          onChange={(file) => handleImageUpload("logoUrl", file)}
          onRemove={() => setForm((f) => ({ ...f, logoUrl: null }))}
          shape="square"
        />

        <div className="md:col-span-2">
          <ImageField
            label={heroLabel}
            value={form.heroImageUrl}
            uploading={uploading === "hero"}
            onChange={(file) => handleImageUpload("heroImageUrl", file)}
            onRemove={() => setForm((f) => ({ ...f, heroImageUrl: null }))}
            shape="wide"
          />
        </div>

        <div className="md:col-span-2">
          <Field
            label={
              form.businessType === "SMARTLINK"
                ? t.settingsForm.taglineLabelSmartlink
                : t.settingsForm.taglineLabelRestaurant
            }
          >
            <Textarea
              value={form.heroTagline ?? ""}
              onChange={(e) => setForm({ ...form, heroTagline: e.target.value })}
              rows={3}
              maxLength={200}
              placeholder={
                form.businessType === "SMARTLINK"
                  ? t.settingsForm.taglinePlaceholderSmartlink
                  : t.settingsForm.taglinePlaceholderRestaurant
              }
            />
          </Field>
        </div>

        {form.businessType === "RESTAURANT" && (
          <div className="md:col-span-2">
            <Checkbox
              checked={form.menuShowPhotos}
              onChange={(e) => setForm({ ...form, menuShowPhotos: e.target.checked })}
            >
              {t.settingsForm.showDishPhotos}{" "}
              <span className="text-ink/70">{t.settingsForm.showDishPhotosNote}</span>
            </Checkbox>
          </div>
        )}
      </Section>

      <Section title={t.settingsForm.contactSection}>
        <Field label={t.settingsForm.email}>
          <Input
            type="email"
            value={form.contactEmail ?? ""}
            onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
            placeholder={t.settingsForm.emailPlaceholder}
          />
        </Field>
        <Field label={t.settingsForm.phone}>
          <Input
            value={form.contactPhone ?? ""}
            onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
            placeholder="+1 555 123 4567"
          />
        </Field>
        <Field label={t.settingsForm.address}>
          <Input
            value={form.address ?? ""}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder={t.settingsForm.addressPlaceholder}
          />
        </Field>
        <Field label={t.settingsForm.alertLanguageLabel} hint={t.settingsForm.alertLanguageHint}>
          <Select value={form.alertLanguage} onChange={(e) => setForm({ ...form, alertLanguage: e.target.value })}>
            <option value="es">Español</option>
            <option value="en">English</option>
          </Select>
        </Field>
      </Section>

      <Section title={t.settingsForm.currencySection}>
        <Field label={t.settingsForm.currencyLabel}>
          <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>

        <div className="md:col-span-2">
          <Checkbox
            checked={Boolean(form.secondaryCurrencyCode)}
            onChange={(e) =>
              setForm({
                ...form,
                secondaryCurrencyCode: e.target.checked ? "AWG" : null,
                secondaryCurrencyRate: e.target.checked ? (form.secondaryCurrencyRate ?? 1.79) : null,
              })
            }
          >
            <span className="font-medium">{t.settingsForm.secondCurrencyToggle}</span>
          </Checkbox>
        </div>

        {form.secondaryCurrencyCode && (
          <div className="md:col-span-2 flex flex-wrap items-end gap-4">
            <div className="w-28 sm:w-40">
              <Field label={t.settingsForm.secondCurrencyLabel}>
                <Select
                  value={form.secondaryCurrencyCode}
                  onChange={(e) => setForm({ ...form, secondaryCurrencyCode: e.target.value })}
                >
                  {SUPPORTED_CURRENCIES.filter((c) => c !== form.currency).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="flex-1 min-w-[10rem] max-w-[13rem]">
              <Field label={t.settingsForm.secondCurrencyRateLabel(form.secondaryCurrencyCode, form.currency)}>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.secondaryCurrencyRate ?? ""}
                  onChange={(e) => setForm({ ...form, secondaryCurrencyRate: Number(e.target.value) })}
                  placeholder="1.79"
                />
              </Field>
            </div>
          </div>
        )}
        <p className="md:col-span-2 text-xs text-ink/70 max-w-md">{t.settingsForm.secondCurrencyHint}</p>
      </Section>

      {enabledModules.includes("ORDERS") && (
        <Section id="propinas" title={t.settingsForm.tipsSection}>
          <div className="md:col-span-2">
            <Checkbox checked={form.tipsEnabled} onChange={(e) => setForm({ ...form, tipsEnabled: e.target.checked })}>
              <span className="font-medium">{t.settingsForm.tipsToggle}</span>
            </Checkbox>
          </div>
          {form.tipsEnabled && (
            <div className="md:col-span-2 max-w-xs">
              <Field label={t.settingsForm.tipsPercentsLabel}>
                <Input value={tipText} onChange={(e) => changeTipPercents(e.target.value)} placeholder="10, 15, 20" inputMode="numeric" />
              </Field>
            </div>
          )}
          <p className="md:col-span-2 text-xs text-ink/70 max-w-md">{t.settingsForm.tipsHint}</p>
        </Section>
      )}

      <Section title={t.settingsForm.timezoneSection}>
        <Field label={t.settingsForm.timezoneLabel}>
          <Select value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>
            {TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                {t.timezones[tz as keyof typeof t.timezones] ?? tz}
              </option>
            ))}
          </Select>
        </Field>
      </Section>

      <Section id="horario" title={t.settingsForm.hoursLabel}>
        <div className="md:col-span-2 flex flex-col gap-1.5">
          <span className="text-xs text-ink/70 mb-1">{t.settingsForm.hoursHint}</span>
          <BusinessHoursEditor hideBuffer onReady={scrollToHashSection} />
        </div>
      </Section>

      <Section title={t.settingsForm.appearanceSection}>
        <div className="md:col-span-2 grid grid-cols-2 gap-4">
          <ColorField
            label={t.settingsForm.background}
            value={form.themeBgColor}
            onChange={(v) => setForm({ ...form, themeBgColor: v })}
          />
          <ColorField
            label={t.settingsForm.text}
            value={form.themeTextColor}
            onChange={(v) => setForm({ ...form, themeTextColor: v })}
          />
          <ColorField
            label={t.settingsForm.buttons}
            value={form.buttonColor}
            onChange={(v) => setForm({ ...form, buttonColor: v })}
          />
          <ColorField
            label={t.settingsForm.buttonText}
            value={form.buttonTextColor}
            onChange={(v) => setForm({ ...form, buttonTextColor: v })}
          />
          <ColorField
            label={t.settingsForm.menuCards}
            value={form.menuCardColor}
            onChange={(v) => setForm({ ...form, menuCardColor: v })}
          />
          <ColorField
            label={t.settingsForm.textOnBackground}
            value={form.menuPageTextColor}
            onChange={(v) => setForm({ ...form, menuPageTextColor: v })}
          />
        </div>

        <div className="md:col-span-2">
          <div
            className="rounded-xl border border-brand/10 px-4 py-4 flex items-center justify-between gap-3"
            style={{ backgroundColor: form.themeBgColor, color: form.themeTextColor }}
          >
            <span className="text-sm">{t.settingsForm.previewPageLabel}</span>
            <span
              className="text-xs font-semibold px-3.5 py-2 rounded-full"
              style={{ backgroundColor: form.buttonColor, color: form.buttonTextColor }}
            >
              {t.settingsForm.previewButtonLabel}
            </span>
          </div>

          <div
            className="rounded-xl px-4 py-3 mt-3"
            style={{ backgroundColor: form.themeBgColor, color: form.menuPageTextColor }}
          >
            <span className="text-xs font-semibold tracking-[0.15em] uppercase opacity-70">
              {t.settingsForm.previewFeaturedLabel}
            </span>
          </div>

          <div
            className="rounded-xl px-4 py-4 mt-3 shadow-[0_4px_20px_-8px_rgba(0,0,0,0.12)]"
            style={{ backgroundColor: form.menuCardColor, color: form.themeTextColor }}
          >
            <span className="text-sm">{t.settingsForm.previewCardLabel}</span>
          </div>
        </div>
      </Section>

      {enabledModules.includes("RESTAURANT") && (
        <Section id="zertoo-eats" title="Zertoo Eats">
          <p className="md:col-span-2 text-sm text-ink/70 -mt-2">{t.settingsForm.zertooEatsDescription}</p>
          <div className="md:col-span-2">
            <Checkbox checked={form.nowEnabled} onChange={(e) => setForm({ ...form, nowEnabled: e.target.checked })}>
              <span className="font-medium">{t.settingsForm.appearOnZertooEats}</span>
            </Checkbox>
          </div>

          {form.nowEnabled && (
            <div className="md:col-span-2 flex flex-col gap-4">
              <div className="max-w-xs">
                <Field label={t.settingsForm.categoryLabel}>
                  <Select
                    value={form.nowCategory ?? ""}
                    onChange={(e) => setForm({ ...form, nowCategory: e.target.value || null })}
                    required
                  >
                    <option value="" disabled>
                      {t.settingsForm.chooseCategoryDefault}
                    </option>
                    {Object.entries(t.nowCategories).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <div className="max-w-xs">
                <Field label={t.settingsForm.secondaryCategoryLabel} hint={t.settingsForm.secondaryCategoryHint}>
                  <Select
                    value={form.nowSecondaryCategory ?? ""}
                    onChange={(e) => setForm({ ...form, nowSecondaryCategory: e.target.value || null })}
                  >
                    <option value="">{t.settingsForm.chooseSecondaryCategoryDefault}</option>
                    {Object.entries(t.nowSecondaryCategories).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <div className="max-w-xs">
                <Field label={t.settingsForm.priceRangeLabel}>
                  <Select
                    value={form.nowPriceRange ?? ""}
                    onChange={(e) => setForm({ ...form, nowPriceRange: e.target.value || null })}
                  >
                    <option value="">{t.settingsForm.choosePriceRangeDefault}</option>
                    {Object.entries(t.nowPriceRanges).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <div className="max-w-md">
                <Field label={t.settingsForm.googleMapsLabel} hint={t.settingsForm.googleMapsHint}>
                  <Input
                    type="url"
                    value={form.googleMapsUrl ?? ""}
                    onChange={(e) => setForm({ ...form, googleMapsUrl: e.target.value || null })}
                    placeholder="https://maps.app.goo.gl/..."
                  />
                </Field>
              </div>

              <div className="max-w-md">
                <Field label={t.settingsForm.reservationUrlLabel} hint={t.settingsForm.reservationUrlHint}>
                  <Input
                    type="url"
                    value={form.nowReservationUrl ?? ""}
                    onChange={(e) => setForm({ ...form, nowReservationUrl: e.target.value || null })}
                    placeholder="https://opentable.com/..."
                  />
                </Field>
              </div>
            </div>
          )}
        </Section>
      )}

      {error && <p role="alert" className="text-danger-600 text-sm mb-3">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={handleSave} disabled={saving} className="w-full sm:w-auto sm:px-6">
          {saving ? t.common.saving : t.settings.save}
        </Button>
        {saved && (
          <span role="status" className="flex items-center gap-1 text-sm text-success-700">
            <Check size={14} aria-hidden /> {t.settings.saved}
          </span>
        )}
      </div>
      </DashboardCard>
    </div>
  );
}

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <div id={id} className="mb-8 scroll-mt-20">
      <h2 className="text-base font-semibold text-brand mb-3">{title}</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 items-start">{children}</div>
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`w-11 h-11 rounded-lg border border-brand/50 bg-white p-1 cursor-pointer ${focusRing}`}
        />
        <span className="text-xs text-ink/70">{value}</span>
      </div>
    </Field>
  );
}

function ImageField({
  label,
  value,
  uploading,
  onChange,
  onRemove,
  shape,
}: {
  label: string;
  value: string | null;
  uploading: boolean;
  onChange: (file: File) => void;
  onRemove: () => void;
  shape: "square" | "wide";
}) {
  const { t } = useDashboardLang();
  const previewClass =
    shape === "square" ? "w-16 h-16 rounded-lg object-cover" : "w-full h-24 rounded-lg object-cover";
  const placeholderClass =
    shape === "square"
      ? "w-16 h-16 rounded-lg bg-surface flex items-center justify-center text-ink/40"
      : "w-full h-24 rounded-lg bg-surface flex items-center justify-center text-ink/40";
  const action = uploading ? t.settingsForm.imageProcessing : value ? t.settingsForm.imageChange : t.settingsForm.imageUpload;

  return (
    <div className="flex flex-col gap-1.5 flex-1">
      <span className="text-sm font-medium text-ink">{label}</span>
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="" className={previewClass} />
      ) : (
        <div className={placeholderClass}>
          <ImageIcon size={20} aria-hidden />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <FileButton
          accept="image/*"
          disabled={uploading}
          aria-label={`${action}: ${label}`}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // permite volver a elegir el mismo archivo
            if (file) onChange(file);
          }}
        >
          {action}
        </FileButton>
        {value && (
          <Button variant="quietDanger" onClick={onRemove} className="!px-3">
            {t.settingsForm.imageRemove}
          </Button>
        )}
      </div>
    </div>
  );
}
