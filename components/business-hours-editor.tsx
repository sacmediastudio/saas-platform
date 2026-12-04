"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { serverErrorText } from "@/lib/server-error-text";
import { Button } from "@/components/button";
import { Checkbox, Input } from "@/components/field";

interface DayRow {
  dayOfWeek: number;
  isOpen: boolean;
  startTime: string;
  endTime: string;
}

// En pantallas angostas se quita el icono de reloj para que la hora se lea
// completa; al tocar el campo el teléfono abre su selector igual.
const timeClass = "min-w-0 !px-2 sm:!px-3 max-sm:[&::-webkit-calendar-picker-indicator]:hidden";

export default function BusinessHoursEditor({
  hideBuffer = false,
  onReady,
}: {
  hideBuffer?: boolean;
  // Avisa cuando el horario ya está dibujado y la página tomó su alto final.
  onReady?: () => void;
} = {}) {
  const { t } = useDashboardLang();
  const text = t.businessHours;
  const [days, setDays] = useState<DayRow[] | null>(null);
  const [bufferMinutes, setBufferMinutes] = useState(15);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/business-hours")
      .then((r) => {
        // Sin esto, un error se leería como "sin horarios" y se podrían guardar vacíos.
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((data) => {
        setDays(data.hours ?? []);
        setBufferMinutes(data.bufferMinutes ?? 15);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!loading) onReady?.();
    // Solo al terminar la carga inicial, no en cada render del padre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  function updateDay(dayOfWeek: number, patch: Partial<DayRow>) {
    setDays((prev) => (prev ? prev.map((d) => (d.dayOfWeek === dayOfWeek ? { ...d, ...patch } : d)) : prev));
  }

  async function handleSave() {
    if (!days) return;
    setSaving(true);
    setError(null);
    setSaved(false);

    const res = await fetch("/api/business-hours", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ days, bufferMinutes }),
    });

    if (!res.ok) {
      setError(await serverErrorText(res, t.serverErrors, text.saveFailed));
      setSaving(false);
      return;
    }

    setSaved(true);
    setSaving(false);
    setTimeout(() => setSaved(false), 2000);
  }

  if (loading || !days) {
    return <p className="text-sm text-ink/70">{text.loading}</p>;
  }

  return (
    <div>
      <div className="flex flex-col gap-2 mb-4">
        {days
          .slice()
          .sort((a, b) => (a.dayOfWeek === 0 ? 7 : a.dayOfWeek) - (b.dayOfWeek === 0 ? 7 : b.dayOfWeek))
          .map((day) => {
            const name = text.days[day.dayOfWeek];
            return (
              <div key={day.dayOfWeek} className="flex flex-wrap items-center gap-x-3 border border-brand/10 rounded-lg px-2 sm:px-3 py-1">
                <div className="w-32 shrink-0">
                  <Checkbox checked={day.isOpen} onChange={(e) => updateDay(day.dayOfWeek, { isOpen: e.target.checked })}>
                    <span className="font-medium">{name}</span>
                  </Checkbox>
                </div>
                {day.isOpen ? (
                  // En celular las horas bajan a una segunda línea y se
                  // reparten el ancho, para que no se salgan del recuadro.
                  <div className="flex w-full items-center gap-2 pb-2 sm:w-auto sm:py-1">
                    <div className="flex-1 min-w-0 sm:flex-none sm:w-36">
                      <Input
                        type="time"
                        aria-label={text.opens(name)}
                        value={day.startTime}
                        onChange={(e) => updateDay(day.dayOfWeek, { startTime: e.target.value })}
                        className={timeClass}
                      />
                    </div>
                    <span className="text-sm text-ink/70">{text.to}</span>
                    <div className="flex-1 min-w-0 sm:flex-none sm:w-36">
                      <Input
                        type="time"
                        aria-label={text.closes(name)}
                        value={day.endTime}
                        onChange={(e) => updateDay(day.dayOfWeek, { endTime: e.target.value })}
                        className={timeClass}
                      />
                    </div>
                  </div>
                ) : (
                  <span className="text-sm text-ink/70">{text.closed}</span>
                )}
              </div>
            );
          })}
      </div>

      {!hideBuffer && (
        <label className="flex flex-wrap items-center gap-3 mb-4 text-sm">
          <span>{text.bufferLabel}</span>
          <span className="block w-24">
            <Input
              type="number"
              min="0"
              max="120"
              step="5"
              value={bufferMinutes}
              onChange={(e) => setBufferMinutes(Number(e.target.value))}
            />
          </span>
          <span className="text-ink/70">{text.minutes}</span>
        </label>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? t.common.saving : text.save}
        </Button>
        {saved && (
          <span role="status" className="flex items-center gap-1 text-sm text-success-700">
            <Check size={14} aria-hidden /> {text.saved}
          </span>
        )}
        {error && <span role="alert" className="text-sm text-danger-600">{error}</span>}
      </div>
    </div>
  );
}
