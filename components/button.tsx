import { forwardRef } from "react";

// Botones del panel. Todos miden al menos 44 px (cómodos para el dedo),
// muestran un contorno al navegar con teclado y se atenúan si no se pueden usar.

export const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

const looks = {
  // La acción principal de la pantalla o del diálogo.
  primary: "bg-highlight text-brand",
  // Alternativa o cancelar.
  secondary: "bg-white text-brand border border-brand/25",
  // Eliminar o quitar, sin competir con la acción principal.
  quietDanger: "text-danger-700",
};

type Variant = keyof typeof looks;

// En un botón el cambio al pasar el cursor solo aplica si se puede usar.
const buttonHover: Record<Variant, string> = {
  primary: "enabled:hover:brightness-105",
  secondary: "enabled:hover:bg-surface",
  quietDanger: "enabled:hover:bg-danger-50",
};
const linkHover: Record<Variant, string> = {
  primary: "hover:brightness-105",
  secondary: "hover:bg-surface",
  quietDanger: "hover:bg-danger-50",
};

const buttonBase = "inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-lg text-sm font-semibold";

// Aspecto de botón para un enlace (<a>).
export function linkButtonClass(variant: Variant = "primary", className = "") {
  return `${buttonBase} ${focusRing} ${looks[variant]} ${linkHover[variant]} ${className}`;
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", type = "button", className = "", ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`${buttonBase} disabled:opacity-50 disabled:cursor-not-allowed ${focusRing} ${looks[variant]} ${buttonHover[variant]} ${className}`}
      {...props}
    />
  );
});

// Botón para elegir un archivo. El selector queda oculto a la vista pero se
// puede alcanzar y abrir con el teclado.
export function FileButton({
  variant = "secondary",
  className = "",
  children,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "className"> & {
  variant?: Variant;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label
      className={`relative cursor-pointer ${buttonBase} has-[:disabled]:opacity-50 has-[:disabled]:cursor-not-allowed has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${looks[variant]} ${linkHover[variant]} ${className}`}
    >
      {children}
      <input type="file" className="sr-only" {...props} />
    </label>
  );
}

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
