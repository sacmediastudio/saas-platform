"use client";

import { useState } from "react";
import { LayoutGrid, Plus, Pencil, Trash2, Lock } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { useConfirm } from "@/components/confirm-dialog";
import { Button, IconButton, linkButtonClass } from "@/components/button";
import Field, { Input } from "@/components/field";

interface Table {
  id: string;
  name: string;
  zone: string | null;
  seats: number | null;
}

interface FormState {
  name: string;
  zone: string;
  seats: string;
}

const EMPTY_FORM: FormState = { name: "", zone: "", seats: "" };

export default function TablesManager({
  moduleEnabled,
  initialTables,
}: {
  moduleEnabled: boolean;
  initialTables: Table[];
}) {
  const { t } = useDashboardLang();
  const ask = useConfirm();
  const s = t.orders.tables;

  const [tables, setTables] = useState(initialTables);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<"form" | "list" | null>(null);

  if (!moduleEnabled) {
    return (
      <DashboardCard>
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-surface flex items-center justify-center shrink-0">
            <Lock size={18} className="text-brand" aria-hidden />
          </div>
          <div>
            <h2 className="text-lg font-semibold mb-1">{s.moduleLockedTitle}</h2>
            <p className="text-sm text-ink/70 mb-3">{s.moduleLockedBody}</p>
            <a href="/dashboard/modules" className={linkButtonClass("primary")}>
              {s.moduleLockedCta}
            </a>
          </div>
        </div>
      </DashboardCard>
    );
  }

  function startCreate() {
    setForm(EMPTY_FORM);
    setFailed(null);
    setEditingId("new");
  }

  function startEdit(table: Table) {
    setForm({ name: table.name, zone: table.zone ?? "", seats: table.seats !== null ? String(table.seats) : "" });
    setFailed(null);
    setEditingId(table.id);
  }

  async function handleSave() {
    if (!form.name.trim() || editingId === null) return;
    setSaving(true);
    setFailed(null);
    const isNew = editingId === "new";
    const payload = {
      name: form.name.trim(),
      zone: form.zone.trim() || null,
      seats: form.seats ? Number(form.seats) : null,
    };
    const res = await fetch(isNew ? "/api/tenant/tables" : `/api/tenant/tables/${editingId}`, {
      method: isNew ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => null);
    if (res?.ok) {
      const { table } = await res.json();
      setTables((prev) => (isNew ? [...prev, table] : prev.map((tb) => (tb.id === table.id ? table : tb))));
      setEditingId(null);
    } else {
      setFailed("form");
    }
    setSaving(false);
  }

  async function handleDelete(table: Table) {
    if (!(await ask({ title: s.confirmDelete(table.name), action: t.dialog.delete, danger: true }))) return;
    setFailed(null);
    const res = await fetch(`/api/tenant/tables/${table.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) setTables((prev) => prev.filter((tb) => tb.id !== table.id));
    else setFailed("list");
  }

  const failedNote = (
    <p role="alert" className="text-sm text-danger-700">
      {t.orders.actionFailed}
    </p>
  );

  return (
    <DashboardCard>
      {/* En celular el botón va debajo del texto, a todo el ancho. */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-brand flex items-center gap-2 mb-1">
            <LayoutGrid size={18} aria-hidden />
            {s.title}
          </h2>
          <p className="text-sm text-ink/70">{s.subtitle}</p>
        </div>
        {editingId === null && (
          <Button variant="secondary" onClick={startCreate} className="sm:shrink-0">
            <Plus size={16} aria-hidden /> {s.add}
          </Button>
        )}
      </div>

      {tables.length === 0 && editingId === null && <p className="text-sm text-ink/70">{s.empty}</p>}

      {tables.length > 0 && (
        <div className="flex flex-col gap-2">
          {tables.map((table) => (
            <div key={table.id} className="border border-brand/10 rounded-lg py-2 pl-3 pr-1.5 flex items-center justify-between gap-2">
              <div className="min-w-0 break-words">
                <p className="text-sm font-semibold">{table.name}</p>
                <p className="text-xs text-ink/70">
                  {[table.zone, table.seats ? s.seatsLabel(table.seats) : null].filter(Boolean).join(" · ") || "—"}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <IconButton onClick={() => startEdit(table)} label={s.editNamed(table.name)}>
                  <Pencil size={16} aria-hidden />
                </IconButton>
                <IconButton onClick={() => handleDelete(table)} label={s.deleteNamed(table.name)} tone="danger">
                  <Trash2 size={16} aria-hidden />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
      )}

      {failed === "list" && <div className="mt-3">{failedNote}</div>}

      {editingId !== null && (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
          className="mt-4 border border-brand/10 rounded-lg p-3 sm:p-4 flex flex-col gap-3"
        >
          <Field label={s.nameLabel}>
            <Input
              autoFocus
              maxLength={60}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={s.namePlaceholder}
            />
          </Field>
          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
            <Field label={s.zoneLabel}>
              <Input
                maxLength={60}
                value={form.zone}
                onChange={(e) => setForm({ ...form, zone: e.target.value })}
                placeholder={s.zonePlaceholder}
              />
            </Field>
            <Field label={s.seatsFieldLabel}>
              <Input
                type="number"
                inputMode="numeric"
                min="1"
                max="100"
                value={form.seats}
                onChange={(e) => setForm({ ...form, seats: e.target.value })}
                placeholder={s.seatsPlaceholder}
              />
            </Field>
          </div>
          {failed === "form" && failedNote}
          <div className="flex flex-wrap gap-2 mt-1">
            <Button type="submit" disabled={saving || !form.name.trim()} className="flex-auto sm:flex-none sm:px-6">
              {saving ? t.orders.saving : t.orders.save}
            </Button>
            <Button variant="secondary" onClick={() => setEditingId(null)} className="flex-auto sm:flex-none">
              {t.common.cancel}
            </Button>
          </div>
        </form>
      )}
    </DashboardCard>
  );
}
