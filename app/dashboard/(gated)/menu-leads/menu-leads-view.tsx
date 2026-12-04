"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import PageHeader from "@/components/page-header";
import { Button } from "@/components/button";
import Field, { Checkbox, Input } from "@/components/field";
import SaveBar from "@/components/save-bar";

interface Lead {
  id: string;
  name: string;
  email: string;
  phone: string;
  claimCode: string;
  redeemedAt: string | null;
}

export default function MenuLeadsView({
  initialEnabled,
  initialButtonLabel,
  initialRewardText,
  initialDailyLimit,
  initialLeads,
}: {
  initialEnabled: boolean;
  initialButtonLabel: string;
  initialRewardText: string;
  initialDailyLimit: number;
  initialLeads: Lead[];
}) {
  const { t } = useDashboardLang();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [buttonLabel, setButtonLabel] = useState(initialButtonLabel);
  const [rewardText, setRewardText] = useState(initialRewardText);
  // Texto, para que el campo se pueda borrar mientras se escribe.
  const [limit, setLimit] = useState(String(initialDailyLimit));
  const [stored, setStored] = useState({
    buttonLabel: initialButtonLabel,
    rewardText: initialRewardText,
    dailyLimit: initialDailyLimit,
  });
  const [leads, setLeads] = useState(initialLeads);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [codeInput, setCodeInput] = useState("");
  const [redeemMsg, setRedeemMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [redeeming, setRedeeming] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    setSaveError(null);
    const dailyLimit = Number(limit);
    const valid =
      !!buttonLabel.trim() && !!rewardText.trim() && Number.isInteger(dailyLimit) && dailyLimit >= 1 && dailyLimit <= 1000;
    if (enabled && !valid) {
      setSaveError(t.menuLeads.invalidSettings);
      return;
    }
    // Al apagar el premio, un campo a medio escribir no debe impedir guardar.
    const next = valid ? { buttonLabel: buttonLabel.trim(), rewardText: rewardText.trim(), dailyLimit } : stored;

    setSaving(true);
    const res = await fetch("/api/tenant/menu-leads", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled, ...next }),
    }).catch(() => null);
    if (res?.ok) {
      setStored(next);
      setButtonLabel(next.buttonLabel);
      setRewardText(next.rewardText);
      setLimit(String(next.dailyLimit));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } else {
      setSaveError(t.menuLeads.saveFailed);
    }
    setSaving(false);
  }

  async function handleRedeemByCode(e: React.FormEvent) {
    e.preventDefault();
    const code = codeInput.trim();
    if (!code || redeeming) return;
    setRedeeming(true);
    setRedeemMsg(null);
    try {
      const res = await fetch("/api/tenant/menu-leads/redeem-by-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (res.ok) {
        const { lead } = await res.json();
        setRedeemMsg({ type: "ok", text: t.menuLeads.redeemedWithName(lead.name) });
        setLeads((prev) => prev.map((l) => (l.id === lead.id ? lead : l)));
        setCodeInput("");
      } else {
        // El servidor responde en español: el texto se arma acá.
        const text =
          res.status === 404
            ? t.menuLeads.codeNotFound
            : res.status === 409
              ? t.menuLeads.codeUsed(leads.find((l) => l.claimCode === code)?.name)
              : t.menuLeads.redeemFailed;
        setRedeemMsg({ type: "error", text });
      }
    } catch {
      setRedeemMsg({ type: "error", text: t.menuLeads.genericError });
    }
    setRedeeming(false);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t.menuLeads.title} subtitle={t.menuLeads.subtitle} />

      <DashboardCard>
        <form noValidate onSubmit={handleSave} className="flex flex-col gap-4">
          <Checkbox checked={enabled} onChange={(e) => setEnabled(e.target.checked)}>
            <span className="font-semibold">{t.menuLeads.activate}</span>
          </Checkbox>

          {enabled && (
            <>
              <Field label={t.menuLeads.buttonText}>
                <Input
                  maxLength={60}
                  value={buttonLabel}
                  onChange={(e) => setButtonLabel(e.target.value)}
                  placeholder={t.menuLeads.buttonPlaceholder}
                />
              </Field>
              <Field label={t.menuLeads.rewardForMessage}>
                <Input
                  maxLength={200}
                  value={rewardText}
                  onChange={(e) => setRewardText(e.target.value)}
                  placeholder={t.menuLeads.rewardPlaceholder}
                />
              </Field>
              <Field label={t.menuLeads.dailyLimit} hint={t.menuLeads.dailyLimitHint}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="1000"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  className="!w-28"
                />
              </Field>
            </>
          )}

          <SaveBar saving={saving} saved={saved} error={saveError} labels={t.menuLeads} />
        </form>
      </DashboardCard>

      {enabled && (
        <>
          <DashboardCard>
            <h2 className="text-base font-semibold text-brand mb-4">{t.menuLeads.redeemCode}</h2>
            <form noValidate onSubmit={handleRedeemByCode} className="flex flex-wrap gap-2">
              <Input
                aria-label={t.menuLeads.codeLabel}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value.toUpperCase());
                  setRedeemMsg(null);
                }}
                placeholder={t.menuLeads.codePlaceholder}
                className="!w-auto flex-1 min-w-[13rem] tracking-wider placeholder:tracking-normal"
              />
              <Button type="submit" disabled={redeeming || !codeInput.trim()} className="flex-auto sm:flex-none sm:px-6">
                <Search size={16} aria-hidden />
                {t.menuLeads.redeem}
              </Button>
            </form>
            <div role="status">
              {redeemMsg?.type === "ok" && <p className="text-sm mt-2 text-success-700">{redeemMsg.text}</p>}
            </div>
            {redeemMsg?.type === "error" && (
              <p role="alert" className="text-sm mt-2 text-danger-700">
                {redeemMsg.text}
              </p>
            )}
          </DashboardCard>

          <DashboardCard>
            <h2 className="text-base font-semibold text-brand mb-4">{t.menuLeads.allCodes(leads.length)}</h2>
            {leads.length === 0 ? (
              <p className="text-sm text-ink/70">{t.menuLeads.noCodesYet}</p>
            ) : (
              <ul className="border border-brand/10 rounded-lg divide-y divide-brand/10">
                {leads.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 sm:px-4 py-3">
                    <div className="min-w-0 flex-1 basis-60 break-words">
                      <p className="text-sm font-semibold">{l.name}</p>
                      <p className="text-xs text-ink/70 break-all">{l.email}</p>
                      <p className="text-xs text-ink/70">{l.phone}</p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
                      <span className="text-sm font-mono font-bold tracking-wider bg-surface px-2 py-1 rounded-lg">
                        {l.claimCode}
                      </span>
                      <span
                        className={`text-xs px-2 py-1 rounded-lg font-medium sm:min-w-[5.5rem] text-center ${
                          l.redeemedAt ? "bg-success-50 text-success-700" : "bg-warning-50 text-warning-800"
                        }`}
                      >
                        {l.redeemedAt ? t.menuLeads.redeemed : t.menuLeads.pending}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </DashboardCard>
        </>
      )}
    </div>
  );
}
