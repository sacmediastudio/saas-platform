// Interruptor con su texto. Toda la fila se puede tocar y, al navegar con
// teclado, el interruptor muestra un contorno.
export default function Switch({
  label,
  ariaLabel,
  checked,
  onChange,
}: {
  label: string;
  // Nombre para lectores de pantalla cuando el texto visible se repite en
  // varias filas; debe empezar igual que el texto visible.
  ariaLabel?: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 min-h-11 cursor-pointer">
      <span className={`text-sm ${checked ? "text-ink" : "text-ink/70"}`}>{label}</span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" aria-label={ariaLabel} checked={checked} onChange={onChange} className="sr-only peer" />
        <span className="block w-11 h-6 rounded-full border border-brand/50 bg-white transition-colors peer-checked:bg-highlight peer-checked:border-brand peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand" />
        <span className="absolute left-1 top-1 w-4 h-4 rounded-full bg-brand/50 transition-transform peer-checked:translate-x-5 peer-checked:bg-brand" />
      </span>
    </label>
  );
}
