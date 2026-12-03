"use client";

import { useState } from "react";
import { Copy, Check, QrCode } from "lucide-react";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import LinkQrModal from "@/components/link-qr-modal";

// Anota que el negocio ya compartió su menú. Si falla (sin permiso o sin
// red) no pasa nada: copiar y ver el QR siguen funcionando igual.
export function markMenuShared() {
  return fetch("/api/tenant/menu-shared", { method: "POST" }).catch(() => null);
}

const iconButton =
  "w-11 h-11 flex items-center justify-center rounded-lg text-[#002D09] hover:bg-white shrink-0";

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
    <div className="flex items-center gap-1 bg-[#F7F8F4] rounded-lg pl-3 pr-1 py-0.5 min-w-0">
      {/* Sin "https://" para que se vea más del link; copiar y QR usan el completo. */}
      <span className="text-sm text-[#002D09] truncate flex-1 min-w-0">{url.replace(/^https?:\/\//, "")}</span>
      <button type="button" onClick={copyLink} aria-label={t.menu.copyLink} title={t.menu.copyLink} className={iconButton}>
        {copied ? <Check size={17} aria-hidden /> : <Copy size={17} aria-hidden />}
      </button>
      <button
        type="button"
        onClick={() => {
          setQrOpen(true);
          share();
        }}
        aria-label={t.qrCode.buttonLabel}
        title={t.qrCode.buttonLabel}
        className={iconButton}
      >
        <QrCode size={17} aria-hidden />
      </button>
      {qrOpen && <LinkQrModal url={url} onClose={() => setQrOpen(false)} />}
    </div>
  );
}
