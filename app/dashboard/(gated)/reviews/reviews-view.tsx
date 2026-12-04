"use client";

import { useCallback, useEffect, useState } from "react";
import { Star, Plus, Pencil, Trash2, X, ExternalLink } from "lucide-react";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import DashboardCard from "@/components/dashboard-card";
import DialogA11y from "@/components/use-dialog-a11y";
import { useConfirm } from "@/components/confirm-dialog";
import PageHeader from "@/components/page-header";
import { Button, IconButton, focusRing } from "@/components/button";
import Field, { Input, Select } from "@/components/field";
import Switch from "@/components/switch";
import { useHydrated } from "@/lib/use-hydrated";
import { isWebAddress } from "@/lib/web-address";

interface ReviewRow {
  id: string;
  reviewerName: string;
  rating: number;
  comment: string | null;
  status: "PUBLISHED" | "HIDDEN" | "REPORTED";
  createdAt: string;
}

type Platform = "GOOGLE" | "TRIPADVISOR" | "YELP" | "FACEBOOK" | "CUSTOM";
interface ExternalLinkRow {
  id: string;
  platform: Platform;
  label: string;
  url: string;
  enabled: boolean;
}

function platformLabels(t: ReturnType<typeof useDashboardLang>["t"]): Record<Platform, string> {
  return {
    GOOGLE: "Google",
    TRIPADVISOR: "TripAdvisor",
    YELP: "Yelp",
    FACEBOOK: "Facebook",
    CUSTOM: t.externalReviewModal.customPlatform,
  };
}

export default function ReviewsView({
  initialReviews,
  avgRating,
}: {
  initialReviews: ReviewRow[];
  avgRating: number;
}) {
  const { t, lang } = useDashboardLang();
  const ask = useConfirm();
  const hydrated = useHydrated();
  const [reviews, setReviews] = useState(initialReviews);
  const [links, setLinks] = useState<ExternalLinkRow[]>([]);
  const [linksState, setLinksState] = useState<"loading" | "ready" | "error">("loading");
  const [linkModal, setLinkModal] = useState<{ mode: "create" | "edit"; link?: ExternalLinkRow } | null>(null);
  // Id de la reseña o del enlace cuya última acción no se pudo completar.
  const [failedId, setFailedId] = useState<string | null>(null);

  const loadLinks = useCallback(async () => {
    setLinksState("loading");
    const res = await fetch("/api/external-review-links").catch(() => null);
    const data = res?.ok ? await res.json().catch(() => null) : null;
    if (!data) {
      setLinksState("error");
      return;
    }
    setLinks(data.links ?? []);
    setLinksState("ready");
  }, []);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  function patch(url: string, body: object) {
    return fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
  }

  // El cambio se ve enseguida; si el servidor no lo acepta, se deshace.
  async function toggleVisibility(review: ReviewRow) {
    const apply = (status: ReviewRow["status"]) =>
      setReviews((list) => list.map((x) => (x.id === review.id ? { ...x, status } : x)));
    const next = review.status === "PUBLISHED" ? "HIDDEN" : "PUBLISHED";
    setFailedId(null);
    apply(next);
    const res = await patch(`/api/reviews/${review.id}`, { status: next });
    if (!res?.ok) {
      apply(review.status);
      setFailedId(review.id);
    }
  }

  async function toggleLinkEnabled(link: ExternalLinkRow) {
    const apply = (enabled: boolean) =>
      setLinks((list) => list.map((x) => (x.id === link.id ? { ...x, enabled } : x)));
    setFailedId(null);
    apply(!link.enabled);
    const res = await patch(`/api/external-review-links/${link.id}`, { enabled: !link.enabled });
    if (!res?.ok) {
      apply(link.enabled);
      setFailedId(link.id);
    }
  }

  async function deleteLink(link: ExternalLinkRow) {
    const confirmed = await ask({
      title: t.reviews.confirmDeleteLink(link.label),
      detail: t.reviews.confirmDeleteLinkDetail,
      action: t.dialog.delete,
      danger: true,
    });
    if (!confirmed) return;
    setFailedId(null);
    const res = await fetch(`/api/external-review-links/${link.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) setLinks((list) => list.filter((x) => x.id !== link.id));
    else setFailedId(link.id);
  }

  const failedNote = (
    <p role="alert" className="w-full text-sm text-danger-700">
      {t.reviews.actionFailed}
    </p>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t.reviews.title} subtitle={t.reviews.subtitle(reviews.length, avgRating.toFixed(1))} />

      <DashboardCard>
        {/* En celular el botón va debajo del texto, a todo el ancho. */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-brand mb-1">{t.reviews.externalTitle}</h2>
            <p className="text-sm text-ink/70">{t.reviews.externalHint}</p>
          </div>
          <Button
            variant="secondary"
            onClick={() => setLinkModal({ mode: "create" })}
            disabled={linksState !== "ready"}
            className="sm:shrink-0"
          >
            <Plus size={16} aria-hidden />
            {t.reviews.addLink}
          </Button>
        </div>

        {linksState === "error" && (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm text-danger-700">
              {t.reviews.linksLoadFailed}
            </p>
            <Button variant="secondary" onClick={loadLinks}>
              {t.reviews.retry}
            </Button>
          </div>
        )}

        {linksState === "ready" && links.length === 0 && <p className="text-sm text-ink/70">{t.reviews.noLinks}</p>}

        {links.length > 0 && (
          <ul className="border border-brand/10 rounded-lg divide-y divide-brand/10">
            {links.map((link) => (
              <li key={link.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 sm:px-4 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-sm font-semibold break-words">{link.label}</p>
                  <p className="text-xs text-ink/70">{platformLabels(t)[link.platform]}</p>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center gap-1.5 min-h-11 rounded-lg text-xs text-ink/70 hover:text-brand underline-offset-2 hover:underline ${focusRing}`}
                  >
                    <ExternalLink size={14} className="shrink-0" aria-hidden />
                    <span className="truncate">{link.url}</span>
                  </a>
                </div>
                <div className="flex items-center gap-1 w-full sm:w-auto">
                  <div className="mr-auto sm:mr-3">
                    <Switch
                      label={t.reviews.visible}
                      ariaLabel={t.reviews.visibleNamed(link.label)}
                      checked={link.enabled}
                      onChange={() => toggleLinkEnabled(link)}
                    />
                  </div>
                  <IconButton onClick={() => setLinkModal({ mode: "edit", link })} label={t.reviews.editLink(link.label)}>
                    <Pencil size={16} aria-hidden />
                  </IconButton>
                  <IconButton onClick={() => deleteLink(link)} label={t.reviews.deleteLink(link.label)} tone="danger">
                    <Trash2 size={16} aria-hidden />
                  </IconButton>
                </div>
                {failedId === link.id && failedNote}
              </li>
            ))}
          </ul>
        )}
      </DashboardCard>

      <DashboardCard>
        <h2 className="text-base font-semibold text-brand mb-4">{t.reviews.receivedTitle}</h2>

        {reviews.length === 0 ? (
          <p className="text-sm text-ink/70">{t.reviews.empty}</p>
        ) : (
          <ul className="border border-brand/10 rounded-lg divide-y divide-brand/10">
            {reviews.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-3 sm:px-4 py-3">
                <div className="min-w-0 flex-1 basis-60 break-words">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 text-sm font-semibold">{r.reviewerName}</p>
                    {r.status === "HIDDEN" && (
                      <span className="text-xs px-2 py-0.5 rounded-lg bg-surface">{t.reviews.hidden}</span>
                    )}
                    {r.status === "REPORTED" && (
                      <span className="text-xs px-2 py-0.5 rounded-lg bg-warning-50 text-warning-800">
                        {t.reviews.reported}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                    <span className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} size={14} className={i < r.rating ? "fill-star text-star" : "text-ink/20"} aria-hidden />
                      ))}
                      <span className="sr-only">{t.reviews.stars(r.rating)}</span>
                    </span>
                    <span className="text-xs text-ink/70">
                      {hydrated &&
                        new Date(r.createdAt).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  </div>
                  {r.comment && <p className="text-sm text-ink/80 mt-1.5">{r.comment}</p>}
                </div>
                <Button
                  variant="secondary"
                  onClick={() => toggleVisibility(r)}
                  aria-label={
                    r.status === "PUBLISHED" ? t.reviews.hideNamed(r.reviewerName) : t.reviews.publishNamed(r.reviewerName)
                  }
                  className="ml-auto"
                >
                  {r.status === "PUBLISHED" ? t.reviews.hide : t.reviews.publish}
                </Button>
                {failedId === r.id && failedNote}
              </li>
            ))}
          </ul>
        )}
      </DashboardCard>

      {linkModal && (
        <ExternalLinkModal
          mode={linkModal.mode}
          link={linkModal.link}
          onClose={() => setLinkModal(null)}
          onCreated={(l) => setLinks((prev) => [...prev, l])}
          onUpdated={(l) => setLinks((prev) => prev.map((x) => (x.id === l.id ? l : x)))}
        />
      )}
    </div>
  );
}

function ExternalLinkModal({
  mode,
  link,
  onClose,
  onCreated,
  onUpdated,
}: {
  mode: "create" | "edit";
  link?: ExternalLinkRow;
  onClose: () => void;
  onCreated: (l: ExternalLinkRow) => void;
  onUpdated: (l: ExternalLinkRow) => void;
}) {
  const { t } = useDashboardLang();
  const [platform, setPlatform] = useState<Platform>(link?.platform ?? "GOOGLE");
  const [label, setLabel] = useState(link?.label ?? "");
  const [url, setUrl] = useState(link?.url ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !label.trim() || !url.trim()) return;
    const address = url.trim();
    // Solo páginas web: el enlace se publica en la página de reseñas.
    if (!isWebAddress(address)) {
      setError(t.externalReviewModal.invalidUrl);
      return;
    }
    setError(null);
    setSaving(true);

    try {
      const path = mode === "create" ? "/api/external-review-links" : `/api/external-review-links/${link!.id}`;
      const method = mode === "create" ? "POST" : "PATCH";
      const res = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, label: label.trim(), url: address }),
      });

      if (!res.ok) {
        setError(t.externalReviewModal.saveFailed);
        setSaving(false);
        return;
      }

      const { link: saved } = await res.json();
      if (mode === "create") onCreated(saved);
      else onUpdated(saved);
      onClose();
    } catch {
      setError(t.externalReviewModal.connectionFailed);
      setSaving(false);
    }
  }

  const title = mode === "create" ? t.externalReviewModal.titleCreate : t.externalReviewModal.titleEdit;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
      <div className="bg-white border border-brand/10 rounded-xl w-full max-w-sm p-5 max-h-[90vh] overflow-y-auto">
        <DialogA11y onClose={onClose} label={title} />
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-semibold text-brand">{title}</h2>
          <IconButton onClick={onClose} label={t.common.close} className="-mr-2">
            <X size={18} aria-hidden />
          </IconButton>
        </div>

        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-3">
          <Field label={t.externalReviewModal.platform}>
            <Select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
              {(Object.keys(platformLabels(t)) as Platform[]).map((p) => (
                <option key={p} value={p}>
                  {platformLabels(t)[p]}
                </option>
              ))}
            </Select>
          </Field>

          <Field label={t.externalReviewModal.buttonText}>
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={t.externalReviewModal.buttonTextPlaceholder}
            />
          </Field>

          <Field label={t.externalReviewModal.url}>
            <Input
              type="url"
              inputMode="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setError(null);
              }}
              placeholder="https://g.page/r/..."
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
            <Button type="submit" disabled={saving || !label.trim() || !url.trim()} className="flex-auto">
              {saving ? t.common.saving : mode === "create" ? t.common.add : t.common.save}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
