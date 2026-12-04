"use client";

import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { IconButton } from "@/components/button";

export interface RowMenuAction {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}

// Botón "⋯" con las acciones de una fila (plato o categoría). Se cierra al
// tocar afuera, con Escape o al elegir una opción.
export default function RowMenu({ label, actions }: { label: string; actions: RowMenuAction[] }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <IconButton ref={buttonRef} label={label} tone="strong" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <MoreHorizontal size={19} aria-hidden />
      </IconButton>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-48 rounded-xl border border-brand/10 bg-white py-1 shadow-lg">
          {actions.map(({ label: text, icon: Icon, onClick, disabled, danger }) => (
            <button
              key={text}
              type="button"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                // La opción desaparece con el menú: el foco queda en "⋯" y un
                // diálogo que se abra sabe a dónde volver.
                buttonRef.current?.focus();
                onClick();
              }}
              className={`flex w-full items-center gap-2.5 px-3.5 min-h-11 text-left text-sm font-medium hover:bg-surface disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand ${
                danger ? "text-danger-700" : "text-brand"
              }`}
            >
              <Icon size={16} aria-hidden />
              {text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
