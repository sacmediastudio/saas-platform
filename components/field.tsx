import { forwardRef } from "react";

// Campos de formulario del panel. El borde se distingue del fondo (contraste
// mayor a 3:1) y el campo activo queda marcado con un borde oscuro doble.
// En celular la letra es de 16 px para que el teléfono no haga zoom al tocarlo.

export const controlClass =
  "w-full min-h-11 bg-white border border-brand/50 rounded-lg px-3 py-2 text-base sm:text-sm placeholder:text-ink/60 outline-none focus:border-brand focus:ring-1 focus:ring-brand disabled:bg-surface disabled:opacity-60";

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className = "", ...props },
  ref
) {
  return <input ref={ref} className={`${controlClass} ${className}`} {...props} />;
});

// Etiqueta arriba del campo y, si hace falta, una aclaración abajo.
export default function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="text-xs text-ink/70">{hint}</span>}
    </label>
  );
}
