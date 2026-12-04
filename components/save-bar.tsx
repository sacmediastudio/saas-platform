import { Check } from "lucide-react";
import { Button } from "@/components/button";

// Pie de un formulario de ajustes: botón de guardar, aviso de que quedó
// guardado y, si falló, el motivo.
export default function SaveBar({
  saving,
  saved,
  error,
  labels,
}: {
  saving: boolean;
  saved: boolean;
  error: string | null;
  labels: { save: string; saving: string; saved: string };
}) {
  return (
    <div className="flex flex-col gap-2">
      {error && (
        <p role="alert" className="text-sm text-danger-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saving} className="w-full sm:w-auto sm:px-6">
          {saving ? labels.saving : labels.save}
        </Button>
        <span role="status" className="text-sm text-success-700">
          {saved && (
            <span className="flex items-center gap-1">
              <Check size={16} aria-hidden /> {labels.saved}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
