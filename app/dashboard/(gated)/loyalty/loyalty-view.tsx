"use client";

import { useState } from "react";
import { Gift, Check, Copy, QrCode } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { uploadImage } from "@/lib/upload-image";
import LinkQrModal from "@/components/link-qr-modal";
import { usePublicUrl } from "@/lib/use-public-url";
import { useConfirm } from "@/components/confirm-dialog";
import PageHeader from "@/components/page-header";
import { Button, FileButton, IconButton } from "@/components/button";
import Field, { Checkbox, Input } from "@/components/field";
import SaveBar from "@/components/save-bar";

interface Card {
  id: string;
  customerName: string | null;
  customerEmail: string;
  stamps: number;
  rewardsRedeemed: number;
}

export default function LoyaltyView({
  initialEnabled,
  initialVisitsNeeded,
  initialReward,
  initialWalletLogoUrl,
  slug,
  initialCards,
}: {
  initialEnabled: boolean;
  initialVisitsNeeded: number;
  initialReward: string;
  initialWalletLogoUrl: string | null;
  slug: string;
  initialCards: Card[];
}) {
  const { t } = useDashboardLang();
  const ask = useConfirm();
  const [enabled, setEnabled] = useState(initialEnabled);
  // Texto, para que el campo se pueda borrar mientras se escribe.
  const [visits, setVisits] = useState(String(initialVisitsNeeded));
  const [reward, setReward] = useState(initialReward);
  const [walletLogoUrl, setWalletLogoUrl] = useState(initialWalletLogoUrl);
  // Lo que está guardado: la lista de clientes y el canje usan esto, no lo
  // que se está editando.
  const [stored, setStored] = useState({ visitsNeeded: initialVisitsNeeded, reward: initialReward });
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [cards, setCards] = useState(initialCards);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [redeeming, setRedeeming] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);

  const publicUrl = usePublicUrl(`/loyalty/${slug}`);
  const registerUrl = `${publicUrl}/tap`;

  async function handleWalletLogoUpload(file: File) {
    setUploadingLogo(true);
    setLogoFailed(false);
    try {
      setWalletLogoUrl(await uploadImage(file, 400, "png"));
    } catch {
      // Se queda con el logo anterior (o sin ninguno).
      setLogoFailed(true);
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    setSaveError(null);
    const visitsNeeded = Number(visits);
    const valid = Number.isInteger(visitsNeeded) && visitsNeeded >= 2 && visitsNeeded <= 50 && !!reward.trim();
    if (enabled && !valid) {
      setSaveError(t.loyalty.invalidSettings);
      return;
    }
    // Al apagar el programa, un campo a medio escribir no debe impedir guardar.
    const next = valid ? { visitsNeeded, reward: reward.trim() } : stored;

    setSaving(true);
    const res = await fetch("/api/tenant/loyalty", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled, ...next, walletLogoUrl }),
    }).catch(() => null);
    if (res?.ok) {
      setStored(next);
      setVisits(String(next.visitsNeeded));
      setReward(next.reward);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } else {
      setSaveError(t.loyalty.saveFailed);
    }
    setSaving(false);
  }

  async function handleRedeem(card: Card) {
    if (!(await ask({ title: t.loyalty.confirmRedeem(card.customerName ?? card.customerEmail), action: t.dialog.redeem }))) return;
    setRedeeming(card.id);
    setFailedId(null);
    const res = await fetch(`/api/tenant/loyalty/${card.id}/redeem`, { method: "POST" }).catch(() => null);
    if (res?.ok) {
      const { card: updated } = await res.json();
      setCards((prev) => prev.map((c) => (c.id === card.id ? updated : c)));
    } else {
      setFailedId(card.id);
    }
    setRedeeming(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t.loyalty.title} subtitle={t.loyalty.subtitle} />

      <DashboardCard>
        <form noValidate onSubmit={handleSave} className="flex flex-col gap-4">
          <Checkbox checked={enabled} onChange={(e) => setEnabled(e.target.checked)}>
            <span className="font-semibold">{t.loyalty.activate}</span>
          </Checkbox>

          {enabled && (
            <>
              <Field label={t.loyalty.visitsForReward}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min="2"
                  max="50"
                  value={visits}
                  onChange={(e) => setVisits(e.target.value)}
                  className="!w-28"
                />
              </Field>
              <Field label={t.loyalty.reward}>
                <Input
                  maxLength={200}
                  value={reward}
                  onChange={(e) => setReward(e.target.value)}
                  placeholder={t.loyalty.rewardPlaceholder}
                />
              </Field>

              <div>
                <p className="text-sm font-medium mb-1.5">{t.loyalty.walletLogo}</p>
                <div className="flex flex-wrap items-center gap-3">
                  {walletLogoUrl && (
                    <div className="w-14 h-14 rounded-lg flex items-center justify-center shrink-0 bg-neutral-200">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={walletLogoUrl} alt="" className="max-w-full max-h-full object-contain" />
                    </div>
                  )}
                  <FileButton
                    accept="image/png"
                    disabled={uploadingLogo}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) handleWalletLogoUpload(file);
                    }}
                  >
                    {uploadingLogo ? t.loyalty.uploadingLogo : t.loyalty.uploadWalletLogo}
                  </FileButton>
                </div>
                <p className="text-xs text-ink/70 mt-1.5">{t.loyalty.walletLogoHint}</p>
                {logoFailed && (
                  <p role="alert" className="text-sm text-danger-700 mt-1.5">
                    {t.loyalty.logoFailed}
                  </p>
                )}
              </div>

              <LinkRow
                title={t.loyalty.registerLinkLabel}
                url={registerUrl}
                hint={t.loyalty.registerLinkHint}
                copyLabel={t.loyalty.copyRegisterLink}
                qrHint={t.loyalty.registerQrHint}
              />
              <LinkRow
                title={t.loyalty.lookupLinkLabel}
                url={publicUrl}
                hint={t.loyalty.shareLinkHint}
                copyLabel={t.loyalty.copyLookupLink}
              />
            </>
          )}

          <SaveBar saving={saving} saved={saved} error={saveError} labels={t.loyalty} />
        </form>
      </DashboardCard>

      {enabled && (
        <DashboardCard>
          <h2 className="text-base font-semibold text-brand mb-4">{t.loyalty.customersWithStamps}</h2>

          {cards.length === 0 ? (
            <p className="text-sm text-ink/70">{t.loyalty.noCustomersYet}</p>
          ) : (
            <ul className="border border-brand/10 rounded-lg divide-y divide-brand/10">
              {cards.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 sm:px-4 py-3">
                  <div className="min-w-0 flex-1 basis-60 break-words">
                    <p className="text-sm font-semibold">{c.customerName ?? c.customerEmail}</p>
                    {/* Sin nombre, el correo ya es el título: no se repite. */}
                    {c.customerName && <p className="text-xs text-ink/70 break-all">{c.customerEmail}</p>}
                  </div>
                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
                    <span className="text-sm font-semibold">
                      {c.stamps} / {stored.visitsNeeded} {t.loyalty.stamps}
                    </span>
                    {c.stamps >= stored.visitsNeeded ? (
                      <Button
                        onClick={() => handleRedeem(c)}
                        disabled={redeeming === c.id}
                        aria-label={t.loyalty.redeemNamed(c.customerName ?? c.customerEmail)}
                      >
                        <Gift size={16} aria-hidden />
                        {t.loyalty.markRedeemed}
                      </Button>
                    ) : (
                      <span className="text-xs text-ink/70 sm:min-w-[6rem] sm:text-right">{t.loyalty.notYet}</span>
                    )}
                  </div>
                  {failedId === c.id && (
                    <p role="alert" className="w-full text-sm text-danger-700">
                      {t.loyalty.actionFailed}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </DashboardCard>
      )}
    </div>
  );
}

// Un enlace público con su botón de copiar y, si corresponde, el de QR.
function LinkRow({
  title,
  url,
  hint,
  copyLabel,
  qrHint,
}: {
  title: string;
  url: string;
  hint: string;
  copyLabel: string;
  qrHint?: string;
}) {
  const { t } = useDashboardLang();
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      return; // el navegador bloqueó el portapapeles
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div>
      <p className="text-sm font-medium mb-1.5">{title}</p>
      <div className="flex items-center gap-1 bg-surface rounded-lg pl-3 pr-1 py-0.5">
        {/* Sin "https://" para que se vea más del link; copiar y QR usan el completo. */}
        <span className="text-sm text-brand truncate flex-1 min-w-0">{url.replace(/^https?:\/\//, "")}</span>
        <IconButton onClick={copy} label={copyLabel} tone="strong" className="enabled:hover:!bg-white">
          {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
        </IconButton>
        {qrHint && (
          <IconButton onClick={() => setQrOpen(true)} label={t.qrCode.buttonLabel} tone="strong" className="enabled:hover:!bg-white">
            <QrCode size={18} aria-hidden />
          </IconButton>
        )}
      </div>
      <span role="status" className="sr-only">
        {copied ? t.loyalty.linkCopied : ""}
      </span>
      <p className="text-xs text-ink/70 mt-1.5">{hint}</p>
      {qrOpen && <LinkQrModal url={url} hint={qrHint} onClose={() => setQrOpen(false)} />}
    </div>
  );
}
