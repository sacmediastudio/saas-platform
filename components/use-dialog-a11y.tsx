"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Diálogos abiertos, el de más arriba al final: solo ese responde al
// teclado (p. ej. el recorte de foto encima del formulario de un plato).
const openDialogs: HTMLElement[] = [];

/**
 * Accesibilidad básica de un diálogo modal. Se coloca como primer hijo del
 * contenedor del diálogo y le aplica a su padre: role="dialog",
 * aria-modal y nombre; al abrirse mueve el foco adentro, lo mantiene
 * dentro con Tab, cierra con Escape y devuelve el foco a lo que lo abrió.
 */
export default function DialogA11y({
  onClose,
  label,
  role = "dialog",
}: {
  onClose: () => void;
  label: string;
  // "alertdialog" para preguntas y avisos que piden respuesta.
  role?: "dialog" | "alertdialog";
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Quién tenía el foco antes de dibujar el diálogo. Se mira acá y no en el
  // efecto porque un autoFocus de adentro ya lo habría movido.
  const openerRef = useRef<Element | null | undefined>(undefined);
  if (openerRef.current === undefined) {
    openerRef.current = typeof document === "undefined" ? null : document.activeElement;
  }

  useEffect(() => {
    marker.current?.parentElement?.setAttribute("aria-label", label);
  }, [label]);

  useEffect(() => {
    const el = marker.current?.parentElement;
    if (!el) return;
    el.setAttribute("role", role);
    el.setAttribute("aria-modal", "true");
    el.setAttribute("tabindex", "-1");

    // Si el que abrió ya no existe (otro diálogo que se cerró al abrir este),
    // se vuelve a donde haya quedado el foco.
    let previous = openerRef.current as HTMLElement | null;
    if (!previous?.isConnected) previous = document.activeElement as HTMLElement | null;

    openDialogs.push(el);
    if (!el.contains(document.activeElement)) {
      const first = el.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? el).focus({ preventScroll: true });
    }

    function onKeyDown(e: KeyboardEvent) {
      if (openDialogs[openDialogs.length - 1] !== el) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !el) return;
      const nodes = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (nodes.length === 0) {
        e.preventDefault();
        return;
      }
      const firstNode = nodes[0];
      const lastNode = nodes[nodes.length - 1];
      if (!el.contains(document.activeElement)) {
        // El botón enfocado desapareció: el foco no debe irse a la página.
        e.preventDefault();
        firstNode.focus();
      } else if (e.shiftKey && document.activeElement === firstNode) {
        e.preventDefault();
        lastNode.focus();
      } else if (!e.shiftKey && document.activeElement === lastNode) {
        e.preventDefault();
        firstNode.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const index = openDialogs.indexOf(el!);
      if (index !== -1) openDialogs.splice(index, 1);
      previous?.focus?.({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <span ref={marker} hidden />;
}
