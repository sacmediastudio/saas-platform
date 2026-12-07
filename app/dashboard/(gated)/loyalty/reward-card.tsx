"use client";

import { useState } from "react";
import DashboardCard from "@/components/dashboard-card";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { uploadImage } from "@/lib/upload-image";
import { Button, FileButton } from "@/components/button";
import Field, { Checkbox, Input, Select } from "@/components/field";
import SaveBar from "@/components/save-bar";

export interface RewardSettings {
  enabled: boolean;
  name: string;
  description: string;
  imageUrl: string | null;
  stationId: string | null;
}

// El producto que se entrega al completar la tarjeta. Se guarda aparte del menú.
export default function RewardCard({
  initial,
  stations,
}: {
  initial: RewardSettings;
  stations: { id: string; name: string }[];
}) {
  const { t } = useDashboardLang();
  const [reward, setReward] = useState(initial);
  const [uploading, setUploading] = useState(false);
  const [uploadFailed, setUploadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<RewardSettings>) => setReward((prev) => ({ ...prev, ...change }));

  async function upload(file: File) {
    setUploading(true);
    setUploadFailed(false);
    try {
      set({ imageUrl: await uploadImage(file, 800) });
    } catch {
      setUploadFailed(true);
    } finally {
      setUploading(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    setError(null);
    if (reward.enabled && !reward.name.trim()) return setError(t.loyalty.rewardNameNeeded);
    setSaving(true);
    const res = await fetch("/api/tenant/loyalty/reward", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reward),
    }).catch(() => null);
    if (res?.ok) {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } else {
      setError(t.loyalty.saveFailed);
    }
    setSaving(false);
  }

  return (
    <DashboardCard>
      <form noValidate onSubmit={save} className="flex flex-col gap-4">
        <div>
          <h2 className="text-base font-semibold text-brand">{t.loyalty.rewardCodeTitle}</h2>
          <p className="text-xs text-ink/70 mt-1">{t.loyalty.rewardCodeIntro}</p>
        </div>
        <Checkbox checked={reward.enabled} onChange={(e) => set({ enabled: e.target.checked })}>
          <span className="font-semibold">{t.loyalty.rewardCodeActivate}</span>
        </Checkbox>

        {reward.enabled && (
          <>
            <p className="text-sm rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2.5">
              {t.loyalty.rewardCodeAppNotice}
            </p>
            <Field label={t.loyalty.rewardName}>
              <Input maxLength={60} value={reward.name} onChange={(e) => set({ name: e.target.value })} placeholder={t.loyalty.rewardNamePlaceholder} />
            </Field>
            <Field label={t.loyalty.rewardDescription}>
              <Input maxLength={200} value={reward.description} onChange={(e) => set({ description: e.target.value })} />
            </Field>
            <div>
              <p className="text-sm font-medium mb-1.5">{t.loyalty.rewardPhoto}</p>
              <div className="flex flex-wrap items-center gap-3">
                {reward.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={reward.imageUrl} alt="" className="w-16 h-16 rounded-lg object-cover" />
                )}
                <FileButton
                  accept="image/*"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) upload(file);
                  }}
                >
                  {uploading ? t.loyalty.uploadingLogo : t.loyalty.rewardPhotoUpload}
                </FileButton>
                {reward.imageUrl && (
                  <Button type="button" variant="quietDanger" onClick={() => set({ imageUrl: null })}>
                    {t.loyalty.rewardPhotoRemove}
                  </Button>
                )}
              </div>
              {uploadFailed && (
                <p role="alert" className="text-sm text-danger-700 mt-1.5">
                  {t.loyalty.logoFailed}
                </p>
              )}
            </div>
            <Field label={t.loyalty.rewardStation} hint={t.loyalty.rewardStationHint}>
              <Select value={reward.stationId ?? ""} onChange={(e) => set({ stationId: e.target.value || null })}>
                <option value="">{t.loyalty.rewardNoStation}</option>
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}

        <SaveBar saving={saving} saved={saved} error={error} labels={t.loyalty} />
      </form>
    </DashboardCard>
  );
}
