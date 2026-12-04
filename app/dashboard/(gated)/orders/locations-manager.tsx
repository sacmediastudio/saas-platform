"use client";

import { useState } from "react";
import { MapPin, Plus, Pencil, Trash2 } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { useConfirm } from "@/components/confirm-dialog";
import { Button, IconButton } from "@/components/button";
import Field, { Checkbox, Input } from "@/components/field";

interface LocationItem {
  id: string;
  name: string;
  address: string | null;
  contactPhone: string | null;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFee: number | null;
  minDeliveryAmount: number | null;
  isActive: boolean;
}

interface FormState {
  name: string;
  address: string;
  contactPhone: string;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFee: string;
  minDeliveryAmount: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  address: "",
  contactPhone: "",
  pickupEnabled: true,
  deliveryEnabled: false,
  deliveryFee: "",
  minDeliveryAmount: "",
};

export default function LocationsManager({ initialLocations }: { initialLocations: LocationItem[] }) {
  const { t } = useDashboardLang();
  const ask = useConfirm();
  const [locations, setLocations] = useState(initialLocations);
  // null = ninguna edición abierta, "new" = creando, o el id de la que se está editando.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<"form" | "list" | null>(null);

  function startCreate() {
    setForm(EMPTY_FORM);
    setFailed(null);
    setEditingId("new");
  }

  function startEdit(loc: LocationItem) {
    setForm({
      name: loc.name,
      address: loc.address ?? "",
      contactPhone: loc.contactPhone ?? "",
      pickupEnabled: loc.pickupEnabled,
      deliveryEnabled: loc.deliveryEnabled,
      deliveryFee: loc.deliveryFee !== null ? String(loc.deliveryFee) : "",
      minDeliveryAmount: loc.minDeliveryAmount !== null ? String(loc.minDeliveryAmount) : "",
    });
    setFailed(null);
    setEditingId(loc.id);
  }

  async function handleSave() {
    if (!form.name.trim() || editingId === null) return;
    setSaving(true);
    setFailed(null);
    const isNew = editingId === "new";
    const payload = {
      name: form.name.trim(),
      address: form.address.trim() || null,
      contactPhone: form.contactPhone.trim() || null,
      pickupEnabled: form.pickupEnabled,
      deliveryEnabled: form.deliveryEnabled,
      deliveryFee: form.deliveryFee ? Number(form.deliveryFee) : null,
      minDeliveryAmount: form.minDeliveryAmount ? Number(form.minDeliveryAmount) : null,
    };
    const res = await fetch(isNew ? "/api/tenant/locations" : `/api/tenant/locations/${editingId}`, {
      method: isNew ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => null);
    if (res?.ok) {
      const { location } = await res.json();
      setLocations((prev) => (isNew ? [...prev, location] : prev.map((l) => (l.id === location.id ? location : l))));
      setEditingId(null);
    } else {
      setFailed("form");
    }
    setSaving(false);
  }

  async function toggleActive(loc: LocationItem) {
    setFailed(null);
    const res = await fetch(`/api/tenant/locations/${loc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !loc.isActive }),
    }).catch(() => null);
    if (res?.ok) {
      const { location } = await res.json();
      setLocations((prev) => prev.map((l) => (l.id === loc.id ? location : l)));
    } else {
      setFailed("list");
    }
  }

  async function handleDelete(loc: LocationItem) {
    if (!(await ask({ title: t.orders.locations.confirmDelete(loc.name), detail: t.orders.locations.confirmDeleteDetail, action: t.dialog.delete, danger: true }))) return;
    setFailed(null);
    const res = await fetch(`/api/tenant/locations/${loc.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) setLocations((prev) => prev.filter((l) => l.id !== loc.id));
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
            <MapPin size={18} aria-hidden />
            {t.orders.locations.title}
          </h2>
          <p className="text-sm text-ink/70">{t.orders.locations.subtitle}</p>
        </div>
        {editingId === null && (
          <Button variant="secondary" onClick={startCreate} className="sm:shrink-0">
            <Plus size={16} aria-hidden /> {t.orders.locations.add}
          </Button>
        )}
      </div>

      {locations.length === 0 && editingId === null && (
        <p className="text-sm text-ink/70">{t.orders.locations.empty}</p>
      )}

      {locations.length > 0 && (
        <div className="flex flex-col gap-3">
          {locations.map((loc) => (
            <div key={loc.id} className="border border-brand/10 rounded-lg p-3 sm:p-4 flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="min-w-0 flex-1 basis-48 break-words">
                <p className="text-sm font-semibold flex items-center gap-2 flex-wrap">
                  {loc.name}
                  {!loc.isActive && (
                    <span className="text-xs px-2 py-0.5 rounded-lg bg-surface text-ink/70">
                      {t.orders.locations.inactive}
                    </span>
                  )}
                </p>
                {loc.address && <p className="text-xs text-ink/70 mt-0.5">{loc.address}</p>}
                <p className="text-xs text-ink/70 mt-1">
                  {[loc.pickupEnabled && t.orders.pickupShort, loc.deliveryEnabled && t.orders.delivery].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="flex items-center gap-1 w-full sm:w-auto sm:ml-auto">
                <Button variant="secondary" onClick={() => toggleActive(loc)} className="mr-auto sm:mr-1">
                  {loc.isActive ? t.orders.locations.deactivate : t.orders.locations.activate}
                </Button>
                <IconButton onClick={() => startEdit(loc)} label={t.orders.locations.editNamed(loc.name)}>
                  <Pencil size={16} aria-hidden />
                </IconButton>
                <IconButton onClick={() => handleDelete(loc)} label={t.orders.locations.deleteNamed(loc.name)} tone="danger">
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
          <Field label={t.orders.locations.nameLabel}>
            <Input
              autoFocus
              maxLength={100}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={t.orders.locations.namePlaceholder}
            />
          </Field>
          <Field label={t.orders.locations.addressLabel}>
            <Input
              maxLength={300}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder={t.orders.locations.addressPlaceholder}
            />
          </Field>
          <Field label={t.orders.locations.phoneLabel}>
            <Input
              type="tel"
              maxLength={30}
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              placeholder={t.orders.locations.phonePlaceholder}
            />
          </Field>
          <div className="flex flex-col">
            <Checkbox checked={form.pickupEnabled} onChange={(e) => setForm({ ...form, pickupEnabled: e.target.checked })}>
              {t.orders.pickup}
            </Checkbox>
            <Checkbox checked={form.deliveryEnabled} onChange={(e) => setForm({ ...form, deliveryEnabled: e.target.checked })}>
              {t.orders.delivery}
            </Checkbox>
          </div>
          {form.deliveryEnabled && (
            <div className="grid grid-cols-2 gap-3 max-w-sm">
              <Field label={t.orders.deliveryFee}>
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={form.deliveryFee}
                  onChange={(e) => setForm({ ...form, deliveryFee: e.target.value })}
                  placeholder="0"
                />
              </Field>
              <Field label={t.orders.minOrder}>
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={form.minDeliveryAmount}
                  onChange={(e) => setForm({ ...form, minDeliveryAmount: e.target.value })}
                  placeholder={t.orders.noMinimum}
                />
              </Field>
            </div>
          )}
          {failed === "form" && failedNote}
          <div className="flex flex-wrap gap-2 mt-1">
            <Button type="submit" disabled={saving || !form.name.trim()} className="flex-auto sm:flex-none sm:px-6">
              {saving ? t.orders.saving : t.orders.save}
            </Button>
            <Button variant="secondary" onClick={() => setEditingId(null)} className="flex-auto sm:flex-none">
              {t.orders.cancel}
            </Button>
          </div>
        </form>
      )}
    </DashboardCard>
  );
}
