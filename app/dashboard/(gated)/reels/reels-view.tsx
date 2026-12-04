"use client";

import { useState } from "react";
import { Plus, Trash2, Heart, X } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import DialogA11y from "@/components/use-dialog-a11y";
import { useConfirm } from "@/components/confirm-dialog";
import PageHeader from "@/components/page-header";
import { Button, FileButton, IconButton } from "@/components/button";
import Field, { Input } from "@/components/field";
import { serverErrorText } from "@/lib/server-error-text";
import {
  REEL_ALLOWED_EXTENSIONS,
  REEL_ALLOWED_TYPES,
  REEL_CAPTION_MAX,
  REEL_DURATION_TOLERANCE_SEC,
  REEL_MAX_DURATION_SEC,
  REEL_MAX_PER_TENANT,
  REEL_MAX_SIZE_BYTES,
} from "@/lib/reels";

interface ReelItem {
  id: string;
  videoUrl: string;
  posterUrl: string;
  durationSec: number;
  caption: string | null;
  likesCount: number;
}

interface VideoInfo {
  duration: number;
  width: number;
  height: number;
  poster: Blob;
}

// Lee duración, tamaño en pantalla y un fotograma (portada) del video
// directo en el navegador, sin subirlo todavía.
function inspectVideo(file: File): Promise<VideoInfo> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    const cleanup = () => URL.revokeObjectURL(url);
    video.onerror = () => {
      cleanup();
      reject(new Error("unreadable"));
    };
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(0.5, (video.duration || 1) / 2);
    };
    video.onseeked = () => {
      try {
        const scale = Math.min(1, 540 / video.videoWidth);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
        const info = { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
        canvas.toBlob(
          (blob) => {
            cleanup();
            blob ? resolve({ ...info, poster: blob }) : reject(new Error("unreadable"));
          },
          "image/jpeg",
          0.82
        );
      } catch {
        cleanup();
        reject(new Error("unreadable"));
      }
    };
    video.src = url;
  });
}

// PUT con progreso (fetch no reporta progreso de subida).
function putWithProgress(url: string, body: Blob, contentType: string, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("put")));
    xhr.onerror = () => reject(new Error("put"));
    xhr.send(body);
  });
}

// Error cuyo texto ya está en el idioma del panel.
class ShownError extends Error {}

function postJson(path: string, payload: object) {
  return fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
}

export default function ReelsView({ initialReels }: { initialReels: ReelItem[] }) {
  const { t } = useDashboardLang();
  const ask = useConfirm();
  const [reels, setReels] = useState(initialReels);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<VideoInfo | null>(null);
  const [posterPreview, setPosterPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [phase, setPhase] = useState<"idle" | "checking" | "uploading">("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);

  const full = reels.length >= REEL_MAX_PER_TENANT;

  function reset() {
    if (posterPreview) URL.revokeObjectURL(posterPreview);
    setPosterPreview(null);
    setOpen(false);
    setFile(null);
    setInfo(null);
    setCaption("");
    setPhase("idle");
    setProgress(0);
    setError(null);
  }

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    // Permite volver a elegir el mismo archivo.
    e.target.value = "";
    if (!picked) return;
    setError(null);
    setInfo(null);
    setFile(null);
    if (posterPreview) URL.revokeObjectURL(posterPreview);
    setPosterPreview(null);

    const ext = picked.name.slice(picked.name.lastIndexOf(".")).toLowerCase();
    const typeOk =
      (REEL_ALLOWED_TYPES as readonly string[]).includes(picked.type) ||
      (picked.type === "" && (REEL_ALLOWED_EXTENSIONS as readonly string[]).includes(ext));
    if (!typeOk) return setError(t.reels.errors.type);
    if (picked.size > REEL_MAX_SIZE_BYTES) return setError(t.reels.errors.size);

    setPhase("checking");
    try {
      const v = await inspectVideo(picked);
      if (v.duration > REEL_MAX_DURATION_SEC + REEL_DURATION_TOLERANCE_SEC) return setError(t.reels.errors.duration);
      if (v.height < v.width) return setError(t.reels.errors.orientation);
      setFile(picked);
      setInfo(v);
      setPosterPreview(URL.createObjectURL(v.poster));
    } catch {
      setError(t.reels.errors.unreadable);
    } finally {
      setPhase("idle");
    }
  }

  async function submit() {
    if (!file || !info) return;
    setPhase("uploading");
    setProgress(0);
    setError(null);
    async function request<T>(path: string, payload: object): Promise<T> {
      const res = await postJson(path, payload);
      if (!res.ok) throw new ShownError(await serverErrorText(res, t.serverErrors, t.reels.errors.generic));
      return res.json();
    }
    type Upload = { uploadUrl: string; publicUrl: string };
    try {
      const videoType = file.type || "video/mp4";
      const video = await request<Upload>("/api/tenant/reels/presign", {
        fileName: file.name,
        fileType: videoType,
        fileSize: file.size,
      });
      await putWithProgress(video.uploadUrl, file, videoType, setProgress);

      const poster = await request<Upload>("/api/uploads/presign", { fileName: "poster.jpg", fileType: "image/jpeg" });
      await putWithProgress(poster.uploadUrl, info.poster, "image/jpeg", () => {});

      const { reel } = await request<{ reel: ReelItem }>("/api/tenant/reels", {
        videoUrl: video.publicUrl,
        posterUrl: poster.publicUrl,
        durationSec: info.duration,
        width: info.width,
        height: info.height,
        caption: caption.trim() || undefined,
      });
      setReels((list) => [reel, ...list]);
      reset();
    } catch (err) {
      setError(err instanceof ShownError ? err.message : t.reels.errors.generic);
      setPhase("idle");
    }
  }

  async function remove(reel: ReelItem) {
    if (!(await ask({ title: t.reels.confirmDelete, detail: t.dialog.irreversible, action: t.dialog.delete, danger: true }))) return;
    setBusyId(reel.id);
    setFailedId(null);
    const res = await fetch(`/api/tenant/reels/${reel.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) setReels((list) => list.filter((r) => r.id !== reel.id));
    else setFailedId(reel.id);
    setBusyId(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t.reels.title}
        subtitle={t.reels.subtitle}
        actions={
          <Button onClick={() => setOpen(true)} disabled={full} className="w-full sm:w-auto">
            <Plus size={16} aria-hidden />
            {t.reels.add}
          </Button>
        }
      />

      <DashboardCard>
        <h2 className="text-base font-semibold text-brand">{t.reels.slotsUsed(reels.length, REEL_MAX_PER_TENANT)}</h2>
        {full && <p className="text-sm text-ink/70 mt-1">{t.reels.limitReached}</p>}

        {reels.length === 0 ? (
          <p className="text-sm text-ink/70 mt-3">{t.reels.empty}</p>
        ) : (
          <ul className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-5 mt-4">
            {reels.map((reel, index) => {
              const name = reel.caption ? `"${reel.caption}"` : String(index + 1);
              return (
                <li key={reel.id} className="min-w-0">
                  <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl bg-black">
                    <video
                      src={reel.videoUrl}
                      poster={reel.posterUrl}
                      aria-label={t.reels.videoNamed(name)}
                      controls
                      playsInline
                      preload="none"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  </div>
                  <div className="mt-1.5 flex items-start justify-between gap-1">
                    <div className="min-w-0 pt-1 break-words">
                      {reel.caption && <p className="text-sm font-semibold line-clamp-2">{reel.caption}</p>}
                      <p className="text-xs text-ink/70 flex flex-wrap items-center gap-x-2 mt-0.5">
                        <span>{t.reels.seconds(reel.durationSec)}</span>
                        <span className="flex items-center gap-1">
                          <Heart size={12} aria-hidden /> {t.reels.likes(reel.likesCount)}
                        </span>
                      </p>
                    </div>
                    <IconButton
                      onClick={() => remove(reel)}
                      disabled={busyId === reel.id}
                      label={t.reels.deleteNamed(name)}
                      tone="danger"
                      className="-mr-2"
                    >
                      <Trash2 size={16} aria-hidden />
                    </IconButton>
                  </div>
                  {failedId === reel.id && (
                    <p role="alert" className="text-sm text-danger-700">
                      {t.reels.actionFailed}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DashboardCard>

      <DashboardCard>
        <h2 className="text-base font-semibold text-brand mb-2">{t.reels.specsTitle}</h2>
        <ul className="list-disc pl-5 text-sm text-ink/80 space-y-1">
          {t.reels.specs.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </DashboardCard>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center px-4" onClick={phase === "uploading" ? undefined : reset}>
          <div
            className="bg-white border border-brand/10 rounded-xl p-5 w-full max-w-sm max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <DialogA11y onClose={phase === "uploading" ? () => {} : reset} label={t.reels.add} />
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-base font-semibold text-brand">{t.reels.add}</h2>
              <IconButton onClick={reset} disabled={phase === "uploading"} label={t.common.close} className="-mr-2">
                <X size={18} aria-hidden />
              </IconButton>
            </div>

            <FileButton
              accept="video/mp4,video/quicktime,.mp4,.mov"
              onChange={onPick}
              disabled={phase !== "idle"}
              className="w-full"
            >
              {file ? t.reels.changeVideo : t.reels.chooseVideo}
            </FileButton>
            <p role="status" className="text-sm text-ink/70">
              {phase === "checking" && <span className="block mt-3">{t.reels.processing}</span>}
            </p>

            {info && file && (
              <div className="mt-3 flex flex-col gap-3">
                <div className="flex gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={posterPreview ?? ""} alt="" className="w-20 aspect-[9/16] rounded-lg object-cover bg-black shrink-0" />
                  <div className="min-w-0 break-all">
                    <p className="text-sm font-medium">{file.name}</p>
                    <p className="text-xs text-ink/70 mt-1">
                      {t.reels.seconds(info.duration)} · {info.width}×{info.height} · {(file.size / 1024 / 1024).toFixed(1)} MB
                    </p>
                  </div>
                </div>
                <Field label={t.reels.captionLabel}>
                  <Input
                    value={caption}
                    maxLength={REEL_CAPTION_MAX}
                    onChange={(e) => setCaption(e.target.value)}
                    disabled={phase === "uploading"}
                    placeholder={t.reels.captionPlaceholder}
                  />
                </Field>
              </div>
            )}

            {phase === "uploading" && (
              <div className="mt-3">
                <div
                  role="progressbar"
                  aria-label={t.reels.uploading}
                  aria-valuenow={progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-2 rounded-full bg-surface overflow-hidden"
                >
                  <div className="h-2 bg-brand" style={{ width: `${progress}%` }} />
                </div>
                <p className="mt-1 text-xs text-ink/70">
                  {t.reels.uploading} {progress}%
                </p>
              </div>
            )}

            {error && (
              <p role="alert" className="mt-3 text-sm text-danger-700">
                {error}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={reset} disabled={phase === "uploading"} className="flex-auto">
                {t.reels.cancel}
              </Button>
              <Button onClick={submit} disabled={!info || phase !== "idle"} className="flex-auto">
                {t.reels.upload}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
