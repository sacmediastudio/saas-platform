"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import DialogA11y from "@/components/use-dialog-a11y";
import { focusRing } from "@/components/button";
import { useDashboardLang } from "@/lib/dashboard-lang-context";

// Confirmaciones y avisos del panel, en lugar de los cuadros del navegador.
//
//   const ask = useConfirm();
//   if (!(await ask({ title: "¿Eliminar?", action: "Eliminar", danger: true }))) return;

interface ConfirmOptions {
  title: string;
  detail?: string;
  // Texto del botón que confirma: nombra lo que va a pasar.
  action: string;
  // Texto del botón que no hace nada; por defecto "Cancelar". Se cambia
  // cuando lo que se confirma es justamente una cancelación.
  dismiss?: string;
  danger?: boolean;
}

interface NoticeOptions {
  title: string;
  detail?: string;
}

type Request = (ConfirmOptions & { kind: "confirm" }) | (NoticeOptions & { kind: "notice" });

interface Api {
  ask: (options: ConfirmOptions) => Promise<boolean>;
  tell: (options: NoticeOptions) => Promise<void>;
}

const ConfirmContext = createContext<Api | null>(null);

function useApi(): Api {
  const api = useContext(ConfirmContext);
  if (!api) throw new Error("Falta ConfirmProvider");
  return api;
}

export function useConfirm() {
  return useApi().ask;
}

export function useNotice() {
  return useApi().tell;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  const answer = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    const resolve = answer.current;
    answer.current = null;
    setRequest(null);
    // Se responde cuando el diálogo ya se cerró y devolvió el foco: lo que
    // siga puede desactivar o quitar el botón que lo abrió.
    if (resolve) setTimeout(() => resolve(ok), 0);
  }, []);

  const open = useCallback((next: Request) => {
    answer.current?.(false);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
      setRequest(next);
    });
  }, []);

  const api = useMemo<Api>(
    () => ({
      ask: (options) => open({ ...options, kind: "confirm" }),
      tell: async (options) => {
        await open({ ...options, kind: "notice" });
      },
    }),
    [open]
  );

  // Si se cambia de pantalla (botón "atrás"), la pregunta queda sin efecto.
  const pathname = usePathname();
  useEffect(() => {
    settle(false);
  }, [pathname, settle]);

  return (
    <ConfirmContext.Provider value={api}>
      {children}
      {request && <ConfirmDialog request={request} onAnswer={settle} />}
    </ConfirmContext.Provider>
  );
}

function ConfirmDialog({ request, onAnswer }: { request: Request; onAnswer: (ok: boolean) => void }) {
  const { t } = useDashboardLang();
  const detailId = useId();
  // flex-auto: si no caben en una línea, cada botón ocupa todo el ancho.
  const button = `flex-auto min-h-11 px-4 rounded-lg text-sm font-semibold ${focusRing}`;
  const lime = `${button} bg-highlight text-brand hover:brightness-105`;

  return (
    <div className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center px-4">
      <div
        aria-describedby={request.detail ? detailId : undefined}
        className="bg-white border border-brand/10 rounded-xl w-full max-w-sm p-5 max-h-[90vh] overflow-y-auto"
      >
        <DialogA11y role="alertdialog" onClose={() => onAnswer(false)} label={request.title} />
        <p className="text-base font-bold text-brand break-words">{request.title}</p>
        {request.detail && (
          <p id={detailId} className="text-sm text-ink/80 mt-2 whitespace-pre-line">
            {request.detail}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 mt-5">
          {request.kind === "confirm" ? (
            <>
              {/* Primero en el orden: es el que recibe el foco al abrir. */}
              <button
                type="button"
                onClick={() => onAnswer(false)}
                className={`${button} border border-brand/20 text-brand hover:bg-surface`}
              >
                {request.dismiss ?? t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => onAnswer(true)}
                className={request.danger ? `${button} bg-danger-700 text-white hover:bg-danger-800` : lime}
              >
                {request.action}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => onAnswer(true)} className={lime}>
              {t.dialog.ok}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
