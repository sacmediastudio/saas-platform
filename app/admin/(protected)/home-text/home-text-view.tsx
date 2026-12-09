"use client";

import { useState } from "react";
import { Type } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";

interface Texts {
  titleEs: string;
  subtitleEs: string;
  titleEn: string;
  subtitleEn: string;
}

// Los textos de fábrica de la app (se muestran como ejemplo en cada campo).
const DEFAULTS: Texts = {
  titleEs: "¿Hambre?",
  subtitleEs: "Tenemos opciones.",
  titleEn: "Hungry?",
  subtitleEn: "We've got options.",
};

const inputClass = "w-full px-3 py-2 rounded-lg border border-[#343233]/15 text-sm";

export default function HomeTextView({ initial }: { initial: Texts }) {
  const [texts, setTexts] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const set = (key: keyof Texts) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setTexts((t) => ({ ...t, [key]: e.target.value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    const res = await fetch("/api/admin/home-text", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(texts),
    });
    setMessage(
      res.ok
        ? { ok: true, text: "Guardado. La app lo muestra la próxima vez que se abra el inicio." }
        : { ok: false, text: "No se pudo guardar. Intenta de nuevo." },
    );
    setSaving(false);
  }

  const field = (key: keyof Texts, label: string) => (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-[#343233]/70">{label}</span>
      <input value={texts[key]} onChange={set(key)} maxLength={40} placeholder={DEFAULTS[key]} className={inputClass} />
    </label>
  );

  return (
    <DashboardCard>
      <h1 className="text-xl font-semibold flex items-center gap-2 mb-1">
        <Type size={20} aria-hidden />
        Texto del inicio de la app
      </h1>
      <p className="text-sm text-[#343233]/70 mb-6">
        El saludo grande que ve en el inicio de Zertoo Eats quien aún no ha iniciado sesión: una línea principal y
        otra de acento debajo. Máximo 40 caracteres cada una. Si dejas un campo vacío, la app usa su texto de fábrica
        (el que aparece de ejemplo en gris).
      </p>

      <form onSubmit={save} className="flex flex-col gap-6">
        <div className="grid sm:grid-cols-2 gap-6">
          <div className="flex flex-col gap-3">
            <p className="text-sm font-semibold">Español</p>
            {field("titleEs", "Línea principal")}
            {field("subtitleEs", "Línea de acento")}
          </div>
          <div className="flex flex-col gap-3">
            <p className="text-sm font-semibold">Inglés</p>
            {field("titleEn", "Línea principal")}
            {field("subtitleEn", "Línea de acento")}
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={saving}
            className="text-sm font-semibold px-4 py-2 rounded-lg bg-[#E7FF00] text-[#002D09] hover:brightness-105 disabled:opacity-50"
          >
            {saving ? "Guardando…" : "Guardar"}
          </button>
          {message && <p className={`text-sm ${message.ok ? "text-[#1E8E3E]" : "text-red-600"}`}>{message.text}</p>}
        </div>
      </form>
    </DashboardCard>
  );
}
