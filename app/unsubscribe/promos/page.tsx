"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/button";

const TEXTS = {
  es: {
    ask: "¿Dejar de recibir correos de este restaurante?",
    detail: "Ya no te llegarán por correo sus promos y especiales.",
    confirm: "Dejar de recibir correos",
    working: "Procesando...",
    done: "Listo",
    doneDetail: "No te enviaremos más correos de este restaurante.",
    error: "No se pudo procesar",
    errorDetail: "El enlace parece inválido o ya no está vigente.",
  },
  en: {
    ask: "Stop emails from this restaurant?",
    detail: "You won't get its promos and specials by email anymore.",
    confirm: "Stop emails",
    working: "Working...",
    done: "Done",
    doneDetail: "We won't email you about this restaurant again.",
    error: "That didn't work",
    errorDetail: "The link looks invalid or is no longer active.",
  },
};

// Se pide confirmar con un botón: algunos correos abren los enlaces solos
// para revisarlos y darían de baja a la persona sin querer.
function PromoUnsubscribeInner() {
  const params = useSearchParams();
  const token = params.get("t");
  const t = TEXTS[params.get("lang") === "en" ? "en" : "es"];
  const [status, setStatus] = useState<"ask" | "working" | "done" | "error">(token ? "ask" : "error");

  async function confirm() {
    setStatus("working");
    const res = await fetch("/api/public/eats/follows/unsubscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    }).catch(() => null);
    setStatus(res?.ok ? "done" : "error");
  }

  return (
    <div className="max-w-sm mx-auto min-h-screen flex flex-col items-center justify-center px-6 text-center">
      {(status === "ask" || status === "working") && (
        <>
          <p className="text-lg font-semibold mb-1">{t.ask}</p>
          <p className="text-sm text-ink/70 mb-5">{t.detail}</p>
          <Button onClick={confirm} disabled={status === "working"}>
            {status === "working" ? t.working : t.confirm}
          </Button>
        </>
      )}
      {status === "done" && (
        <div role="status" className="flex flex-col items-center">
          <CheckCircle2 size={40} className="text-green-600 mb-4" aria-hidden />
          <p className="text-lg font-semibold mb-1">{t.done}</p>
          <p className="text-sm text-ink/70">{t.doneDetail}</p>
        </div>
      )}
      {status === "error" && (
        <div role="alert" className="flex flex-col items-center">
          <XCircle size={40} className="text-red-500 mb-4" aria-hidden />
          <p className="text-lg font-semibold mb-1">{t.error}</p>
          <p className="text-sm text-ink/70">{t.errorDetail}</p>
        </div>
      )}
    </div>
  );
}

export default function PromoUnsubscribePage() {
  return (
    <Suspense fallback={null}>
      <PromoUnsubscribeInner />
    </Suspense>
  );
}
