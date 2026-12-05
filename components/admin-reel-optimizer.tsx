"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardCard from "@/components/dashboard-card";
import { Button } from "@/components/button";

interface Status {
  ffmpeg: boolean;
  hdr: boolean;
  total: number;
  pending: number;
  processing: number;
  failed: number;
  lastError: string | null;
}

const URL = "/api/admin/reels/optimize";

export default function AdminReelOptimizer() {
  const [status, setStatus] = useState<Status | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(URL, { cache: "no-store" }).catch(() => null);
    if (res?.ok) setStatus(await res.json());
    else setError("No se pudo consultar el estado de los reels.");
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Mientras hay conversiones en curso, se actualiza solo.
  const busy = (status?.processing ?? 0) > 0;
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [busy, load]);

  async function start() {
    setSending(true);
    setError(null);
    const res = await fetch(URL, { method: "POST" }).catch(() => null);
    if (res?.ok) setStatus(await res.json());
    else setError((await res?.json().catch(() => null))?.error ?? "No se pudo iniciar la conversión.");
    setSending(false);
  }

  return (
    <DashboardCard>
      <h2 className="text-sm font-semibold mb-1">Videos de reels</h2>
      <div role="status" className="text-sm text-[#343233]/70">
        {!status && !error && <p>Consultando...</p>}
        {status && (
          <>
            <p>
              {status.pending === 0
                ? `Reels convertidos a 1080p: ${status.total} de ${status.total}.`
                : `Reels sin convertir a 1080p: ${status.pending} de ${status.total}.`}
              {status.processing > 0 && ` Convirtiendo ${status.processing}...`}
            </p>
            {!status.ffmpeg && <p>El servidor no tiene ffmpeg: no se puede convertir.</p>}
            {status.ffmpeg && !status.hdr && <p>El servidor no puede convertir videos HDR (falta zscale).</p>}
            {status.failed > 0 && (
              <p className="break-words">
                Fallaron {status.failed}: {status.lastError}
              </p>
            )}
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger-700 mt-1">
          {error}
        </p>
      )}
      {status && status.pending > 0 && (
        <Button onClick={start} disabled={sending || busy || !status.ffmpeg} className="mt-3">
          Convertir pendientes
        </Button>
      )}
    </DashboardCard>
  );
}
