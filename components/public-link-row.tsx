"use client";

import { useState } from "react";
import { Check, Copy, QrCode } from "lucide-react";
import { IconButton } from "@/components/button";
import LinkQrModal from "@/components/link-qr-modal";
import { useDashboardLang } from "@/lib/dashboard-lang-context";

// Un enlace público para compartir: título, dirección, copiar y (si se pide)
// el código QR.
export default function PublicLinkRow({
  title,
  url,
  hint,
  copyLabel,
  copiedText,
  qr = false,
  qrHint,
}: {
  title: string;
  url: string;
  hint: string;
  copyLabel: string;
  copiedText: string;
  qr?: boolean;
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
        {qr && (
          <IconButton onClick={() => setQrOpen(true)} label={t.qrCode.buttonLabel} tone="strong" className="enabled:hover:!bg-white">
            <QrCode size={18} aria-hidden />
          </IconButton>
        )}
      </div>
      <span role="status" className="sr-only">
        {copied ? copiedText : ""}
      </span>
      <p className="text-xs text-ink/70 mt-1.5">{hint}</p>
      {qrOpen && <LinkQrModal url={url} hint={qrHint} onClose={() => setQrOpen(false)} />}
    </div>
  );
}
