"use client";

import { useState } from "react";
import { Copy, Check, QrCode } from "lucide-react";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import LinkQrModal from "@/components/link-qr-modal";
import { IconButton } from "@/components/button";

// Anota que el negocio ya compartió su menú. Si falla (sin permiso o sin
// red) no pasa nada: copiar y ver el QR siguen funcionando igual.
export function markMenuShared() {
  return fetch("/api/tenant/menu-shared", { method: "POST" }).catch(() => null);
}

export default function MenuLinkRow({ url, onShared }: { url: string; onShared?: () => void }) {
  const { t } = useDashboardLang();
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  async function share() {
    await markMenuShared();
    onShared?.();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      return; // el navegador bloqueó el portapapeles
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    share();
  }

  return (
    <div className="flex items-center gap-1 bg-surface rounded-lg pl-3 pr-1 py-0.5 min-w-0">
      {/* Sin "https://" para que se vea más del link; copiar y QR usan el completo. */}
      <span className="text-sm text-brand truncate flex-1 min-w-0">{url.replace(/^https?:\/\//, "")}</span>
      <IconButton onClick={copyLink} label={t.menu.copyLink} tone="strong" className="enabled:hover:!bg-white">
        {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
      </IconButton>
      <IconButton
        onClick={() => {
          setQrOpen(true);
          share();
        }}
        label={t.qrCode.buttonLabel}
        tone="strong"
        className="enabled:hover:!bg-white"
      >
        <QrCode size={18} aria-hidden />
      </IconButton>
      {qrOpen && <LinkQrModal url={url} onClose={() => setQrOpen(false)} />}
    </div>
  );
}
