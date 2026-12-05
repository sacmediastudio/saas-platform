"use client";

import { useState } from "react";
import { Plus, Pencil, Trash2, X, Heart, Image as ImageIcon } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { uploadImage } from "@/lib/upload-image";
import DialogA11y from "@/components/use-dialog-a11y";
import { useConfirm } from "@/components/confirm-dialog";
import PageHeader from "@/components/page-header";
import { Button, FileButton, IconButton, focusRing } from "@/components/button";
import Field, { Input, Textarea } from "@/components/field";
import Switch from "@/components/switch";

interface Promotion {
  id: string;
  kind: "PROMO" | "SPECIAL";
  title: string;
  description: string | null;
  imageUrl: string | null;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
}

export default function PromotionsView({
  initialPromotions,
  followers,
}: {
  initialPromotions: Promotion[];
  followers: number;
}) {
  const { t } = useDashboardLang();
  const ask = useConfirm();
  const [promotions, setPromotions] = useState(initialPromotions);
  const [modal, setModal] = useState<{ mode: "create" | "edit"; promo?: Promotion } | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);

  // El cambio se ve enseguida; si el servidor no lo acepta, se deshace.
  async function toggleActive(promo: Promotion) {
    const apply = (active: boolean) =>
      setPromotions((list) => list.map((p) => (p.id === promo.id ? { ...p, active } : p)));
    setFailedId(null);
    apply(!promo.active);
    const res = await fetch(`/api/promotions/${promo.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !promo.active }),
    }).catch(() => null);
    if (!res?.ok) {
      apply(promo.active);
      setFailedId(promo.id);
    }
  }

  async function deletePromo(promo: Promotion) {
    const confirmed = await ask({
      title: t.promotions.confirmDelete(promo.title),
      detail: t.dialog.irreversible,
      action: t.dialog.delete,
      danger: true,
    });
    if (!confirmed) return;
    setFailedId(null);
    const res = await fetch(`/api/promotions/${promo.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) setPromotions((list) => list.filter((p) => p.id !== promo.id));
    else setFailedId(promo.id);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t.promotions.title}
        subtitle={t.promotions.subtitle}
        actions={
          <Button onClick={() => setModal({ mode: "create" })} className="w-full sm:w-auto">
            <Plus size={16} aria-hidden />
            {t.promotions.addPromotion}
          </Button>
        }
      />

      <p className="flex items-start gap-2 text-sm text-ink/70">
        <Heart size={16} className="mt-0.5 shrink-0" aria-hidden />
        <span>{followers > 0 ? t.promotions.followersAlert(followers) : t.promotions.followersNone}</span>
      </p>

      <DashboardCard>
        {promotions.length === 0 ? (
          <p className="text-sm text-ink/70">{t.promotions.empty}</p>
        ) : (
          <ul className="border border-brand/10 rounded-lg divide-y divide-brand/10">
            {promotions.map((promo) => (
              <li key={promo.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 sm:px-4 py-3">
                <div className="min-w-0 flex-1 basis-60 flex items-start gap-3">
                  {promo.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={promo.imageUrl} alt="" className="w-14 h-14 rounded-lg object-cover shrink-0" />
                  )}
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <span
                      className={`inline-block text-[11px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full text-white ${
                        promo.kind === "SPECIAL" ? "bg-promo-special" : "bg-promo-offer"
                      }`}
                    >
                      {promo.kind === "SPECIAL" ? t.promotions.kindSpecial : t.promotions.kindPromo}
                    </span>
                    <p className="text-sm font-semibold mt-1">{promo.title}</p>
                    {promo.description && <p className="text-sm text-ink/70 mt-0.5">{promo.description}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-1 w-full sm:w-auto">
                  <div className="mr-auto sm:mr-3">
                    <Switch
                      label={t.promotions.active}
                      ariaLabel={t.promotions.activeNamed(promo.title)}
                      checked={promo.active}
                      onChange={() => toggleActive(promo)}
                    />
                  </div>
                  <IconButton onClick={() => setModal({ mode: "edit", promo })} label={t.promotions.editNamed(promo.title)}>
                    <Pencil size={16} aria-hidden />
                  </IconButton>
                  <IconButton onClick={() => deletePromo(promo)} label={t.promotions.deleteNamed(promo.title)} tone="danger">
                    <Trash2 size={16} aria-hidden />
                  </IconButton>
                </div>
                {failedId === promo.id && (
                  <p role="alert" className="w-full text-sm text-danger-700">
                    {t.promotions.actionFailed}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </DashboardCard>

      {modal && (
        <PromotionModal
          mode={modal.mode}
          promo={modal.promo}
          onClose={() => setModal(null)}
          onCreated={(p) => setPromotions((prev) => [p, ...prev])}
          onUpdated={(p) => setPromotions((prev) => prev.map((x) => (x.id === p.id ? p : x)))}
        />
      )}
    </div>
  );
}

function PromotionModal({
  mode,
  promo,
  onClose,
  onCreated,
  onUpdated,
}: {
  mode: "create" | "edit";
  promo?: Promotion;
  onClose: () => void;
  onCreated: (p: Promotion) => void;
  onUpdated: (p: Promotion) => void;
}) {
  const { t } = useDashboardLang();
  const [kind, setKind] = useState<"PROMO" | "SPECIAL">(promo?.kind ?? "PROMO");
  const [title, setTitle] = useState(promo?.title ?? "");
  const [description, setDescription] = useState(promo?.description ?? "");
  const [imageUrl, setImageUrl] = useState<string | null>(promo?.imageUrl ?? null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleImageUpload(file: File) {
    setUploading(true);
    setError(null);
    try {
      setImageUrl(await uploadImage(file, 1200));
    } catch {
      setError(t.promotions.imageFailed);
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || uploading || !title.trim()) return;
    setError(null);
    setSaving(true);

    try {
      const path = mode === "create" ? "/api/promotions" : `/api/promotions/${promo!.id}`;
      const method = mode === "create" ? "POST" : "PATCH";
      // Al editar, null borra lo que había; al crear, el campo no se envía.
      const empty = mode === "edit" ? null : undefined;
      const res = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          title: title.trim(),
          description: description.trim() || empty,
          imageUrl: imageUrl ?? empty,
        }),
      });

      if (!res.ok) {
        setError(t.promotions.saveFailed);
        setSaving(false);
        return;
      }

      const body = await res.json();
      const saved: Promotion = body.promotion;
      if (mode === "create") onCreated(saved);
      else onUpdated(saved);
      onClose();
    } catch {
      setError(t.promotions.genericError);
      setSaving(false);
    }
  }

  const heading = mode === "create" ? t.promotions.addTitle : t.promotions.editTitle;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
      <div className="bg-white border border-brand/10 rounded-xl w-full max-w-sm p-5 max-h-[90vh] overflow-y-auto">
        <DialogA11y onClose={onClose} label={heading} />
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-semibold text-brand">{heading}</h2>
          <IconButton onClick={onClose} label={t.common.close} className="-mr-2">
            <X size={18} aria-hidden />
          </IconButton>
        </div>

        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-3">
          <fieldset>
            <legend className="text-sm font-medium mb-1.5">{t.promotions.kindLabel}</legend>
            <div className="flex gap-2">
              {(["PROMO", "SPECIAL"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={kind === value}
                  onClick={() => setKind(value)}
                  className={`flex-1 min-h-11 rounded-lg text-sm font-semibold border-2 ${focusRing} ${
                    kind !== value
                      ? "border-brand/25 text-ink/70"
                      : value === "PROMO"
                        ? "border-promo-offer bg-promo-offer/10 text-brand"
                        : "border-promo-special bg-promo-special/10 text-brand"
                  }`}
                >
                  {value === "PROMO" ? t.promotions.kindPromo : t.promotions.kindSpecial}
                </button>
              ))}
            </div>
          </fieldset>

          <Field label={t.promotions.promoTitle}>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              placeholder={t.promotions.promoTitlePlaceholder}
            />
          </Field>

          <div>
            <p className="text-sm font-medium mb-1.5">{t.promotions.imageLabel}</p>
            <div className="flex items-center gap-3">
              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl} alt="" className="w-16 h-16 rounded-lg object-cover shrink-0" />
              ) : (
                <div className="w-16 h-16 rounded-lg bg-surface flex items-center justify-center text-ink/40 shrink-0">
                  <ImageIcon size={20} aria-hidden />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1">
                <FileButton
                  accept="image/*"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) handleImageUpload(file);
                  }}
                >
                  {uploading
                    ? t.promotions.imageProcessing
                    : imageUrl
                      ? t.promotions.imageChange
                      : t.promotions.imageUpload}
                </FileButton>
                {imageUrl && (
                  <Button variant="quietDanger" onClick={() => setImageUrl(null)}>
                    {t.promotions.imageRemove}
                  </Button>
                )}
              </div>
            </div>
            <p className="text-xs text-ink/70 mt-1.5">{t.promotions.imageHint}</p>
          </div>

          <Field label={t.promotions.description}>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder={t.promotions.descriptionPlaceholder}
            />
          </Field>

          {error && (
            <p role="alert" className="text-sm text-danger-700">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-2 mt-1">
            <Button variant="secondary" onClick={onClose} className="flex-auto">
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={saving || uploading || !title.trim()} className="flex-auto">
              {saving ? t.promotions.saving : mode === "create" ? t.promotions.add : t.promotions.save}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
