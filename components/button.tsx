import { forwardRef } from "react";

// Botones del panel. Todos miden al menos 44 px (cómodos para el dedo),
// muestran un contorno al navegar con teclado y se atenúan si no se pueden usar.

export const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

const buttonVariants = {
  // La acción principal de la pantalla o del diálogo.
  primary: "bg-highlight text-brand enabled:hover:brightness-105",
  // Alternativa o cancelar.
  secondary: "bg-white text-brand border border-brand/25 enabled:hover:bg-surface",
  // Eliminar o quitar, sin competir con la acción principal.
  quietDanger: "text-danger-700 enabled:hover:bg-danger-50",
};

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof buttonVariants;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", type = "button", className = "", ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-lg text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed ${focusRing} ${buttonVariants[variant]} ${className}`}
      {...props}
    />
  );
});

const iconTones = {
  neutral: "text-ink/70 enabled:hover:text-brand enabled:hover:bg-surface",
  // Icono que indica algo ya configurado.
  strong: "text-brand enabled:hover:bg-surface",
  danger: "text-ink/70 enabled:hover:text-danger-700 enabled:hover:bg-danger-50",
};

type IconButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  // Nombre para lectores de pantalla; también aparece al pasar el cursor.
  label: string;
  tone?: keyof typeof iconTones;
};

// Botón que solo lleva un icono: área táctil de 44 × 44 px.
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, title, tone = "neutral", type = "button", className = "", ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={title ?? label}
      className={`inline-flex items-center justify-center w-11 h-11 shrink-0 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed ${focusRing} ${iconTones[tone]} ${className}`}
      {...props}
    />
  );
});
