"use client";

import { useState } from "react";
import { ChefHat, Printer as PrinterIcon, Plus, Pencil, Trash2, Lock, KeyRound, Copy, Check } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { useConfirm } from "@/components/confirm-dialog";
import { Button, IconButton, linkButtonClass } from "@/components/button";
import Field, { Checkbox, Input, Select } from "@/components/field";
import { ticketStyleFor } from "@/lib/ticket-style";

interface Station {
  id: string;
  name: string;
  ticketStyle: string | null;
}
interface PrinterItem {
  id: string;
  name: string;
  ipAddress: string;
  port: number;
  stationId: string | null;
  printsReceipts: boolean;
  station: { id: string; name: string } | null;
}
interface CategoryRow {
  id: string;
  name: string;
  stationId: string | null;
}

export default function StationsPrintersManager({
  moduleEnabled,
  initialStations,
  initialPrinters,
  initialCategories,
  initialPrintBridgeConfigured,
}: {
  moduleEnabled: boolean;
  initialStations: Station[];
  initialPrinters: PrinterItem[];
  initialCategories: CategoryRow[];
  initialPrintBridgeConfigured: boolean;
}) {
  const { t } = useDashboardLang();
  const ask = useConfirm();
  const s = t.orders.stationsPrinters;

  const [stations, setStations] = useState(initialStations);
  const [printers, setPrinters] = useState(initialPrinters);
  const [categories, setCategories] = useState(initialCategories);
  const [bridgeConfigured, setBridgeConfigured] = useState(initialPrintBridgeConfigured);
  const [newApiKey, setNewApiKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [bridgeBusy, setBridgeBusy] = useState(false);

  const [addingStation, setAddingStation] = useState(false);
  const [stationName, setStationName] = useState("");
  const [editingStationId, setEditingStationId] = useState<string | null>(null);

  const [addingPrinter, setAddingPrinter] = useState(false);
  const [printerForm, setPrinterForm] = useState({ name: "", ipAddress: "", port: "9100", stationId: "" });
  const [editingPrinterId, setEditingPrinterId] = useState<string | null>(null);

  const [savingRouting, setSavingRouting] = useState<string | null>(null);
  // En qué tarjeta falló la última acción, para avisar justo ahí.
  const [failed, setFailed] = useState<"stations" | "printers" | "routing" | "bridge" | null>(null);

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

  // Todas las llamadas pasan por aquí: si algo falla, se avisa en su tarjeta.
  async function request(card: NonNullable<typeof failed>, url: string, method: string, body?: object) {
    setFailed(null);
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    }).catch(() => null);
    if (res?.ok) return res;
    setFailed(card);
    return null;
  }

  async function createStation() {
    if (!stationName.trim()) return;
    const res = await request("stations", "/api/tenant/order-stations", "POST", { name: stationName.trim() });
    if (res) {
      const { station } = await res.json();
      setStations((prev) => [...prev, station].sort((a, b) => a.name.localeCompare(b.name)));
      setStationName("");
      setAddingStation(false);
    }
  }

  async function renameStation(station: Station, name: string) {
    if (!name.trim() || name.trim() === station.name) {
      setEditingStationId(null);
      return;
    }
    const res = await request("stations", `/api/tenant/order-stations/${station.id}`, "PATCH", { name: name.trim() });
    if (res) {
      const { station: updated } = await res.json();
      setStations((prev) => prev.map((st) => (st.id === station.id ? updated : st)).sort((a, b) => a.name.localeCompare(b.name)));
      setEditingStationId(null);
    }
  }

  async function updateTicketStyle(station: Station, ticketStyle: string) {
    const res = await request("stations", `/api/tenant/order-stations/${station.id}`, "PATCH", { ticketStyle });
    if (res) {
      const { station: updated } = await res.json();
      setStations((prev) => prev.map((st) => (st.id === station.id ? updated : st)));
    }
  }

  async function deleteStation(station: Station) {
    if (!(await ask({ title: s.confirmDeleteStation(station.name), detail: s.confirmDeleteStationDetail, action: t.dialog.delete, danger: true }))) return;
    const res = await request("stations", `/api/tenant/order-stations/${station.id}`, "DELETE");
    if (res) {
      setStations((prev) => prev.filter((st) => st.id !== station.id));
      setPrinters((prev) => prev.map((p) => (p.stationId === station.id ? { ...p, stationId: null, station: null } : p)));
      setCategories((prev) => prev.map((c) => (c.stationId === station.id ? { ...c, stationId: null } : c)));
    }
  }

  async function createPrinter() {
    if (!printerForm.name.trim() || !printerForm.ipAddress.trim()) return;
    const res = await request("printers", "/api/tenant/order-printers", "POST", {
      name: printerForm.name.trim(),
      ipAddress: printerForm.ipAddress.trim(),
      port: Number(printerForm.port) || 9100,
      stationId: printerForm.stationId || null,
    });
    if (res) {
      const { printer } = await res.json();
      setPrinters((prev) => [...prev, printer].sort((a, b) => a.name.localeCompare(b.name)));
      setPrinterForm({ name: "", ipAddress: "", port: "9100", stationId: "" });
      setAddingPrinter(false);
    }
  }

  async function updatePrinterStation(printerId: string, stationId: string) {
    const res = await request("printers", `/api/tenant/order-printers/${printerId}`, "PATCH", { stationId: stationId || null });
    if (res) {
      const { printer } = await res.json();
      setPrinters((prev) => prev.map((p) => (p.id === printerId ? printer : p)));
    }
  }

  async function togglePrinterReceipts(printerId: string, printsReceipts: boolean) {
    const res = await request("printers", `/api/tenant/order-printers/${printerId}`, "PATCH", { printsReceipts });
    if (res) {
      const { printer } = await res.json();
      // Varias impresoras pueden estar marcadas; el recibo sale en la
      // primera por nombre entre las marcadas.
      setPrinters((prev) => prev.map((p) => (p.id === printerId ? printer : p)));
    }
  }

  async function deletePrinter(printer: PrinterItem) {
    if (!(await ask({ title: s.confirmDeletePrinter(printer.name), action: t.dialog.delete, danger: true }))) return;
    const res = await request("printers", `/api/tenant/order-printers/${printer.id}`, "DELETE");
    if (res) setPrinters((prev) => prev.filter((p) => p.id !== printer.id));
  }

  async function updateCategoryStation(categoryId: string, stationId: string) {
    setSavingRouting(categoryId);
    const res = await request("routing", "/api/tenant/order-category-routing", "PATCH", { categoryId, stationId: stationId || null });
    if (res) {
      const { category } = await res.json();
      setCategories((prev) => prev.map((c) => (c.id === categoryId ? category : c)));
    }
    setSavingRouting(null);
  }

  async function generateBridgeKey() {
    if (bridgeConfigured && !(await ask({ title: s.confirmRegenerateBridgeKey, detail: s.confirmRegenerateBridgeKeyDetail, action: t.dialog.regenerate, danger: true }))) return;
    setBridgeBusy(true);
    const res = await request("bridge", "/api/tenant/print-bridge-key", "POST");
    if (res) {
      const { apiKey } = await res.json();
      setNewApiKey(apiKey);
      setBridgeConfigured(true);
      setCopied(false);
      setCopyFailed(false);
    }
    setBridgeBusy(false);
  }

  async function revokeBridgeKey() {
    if (!(await ask({ title: s.confirmRevokeBridgeKey, detail: s.confirmRevokeBridgeKeyDetail, action: t.dialog.revoke, danger: true }))) return;
    setBridgeBusy(true);
    const res = await request("bridge", "/api/tenant/print-bridge-key", "DELETE");
    if (res) {
      setBridgeConfigured(false);
      setNewApiKey(null);
    }
    setBridgeBusy(false);
  }

  function copyBridgeKey() {
    if (!newApiKey) return;
    navigator.clipboard.writeText(newApiKey).then(
      () => {
        setCopied(true);
        setCopyFailed(false);
      },
      () => setCopyFailed(true)
    );
  }

  // Cierra el cuadro de la clave nueva. Si nunca se copió, se confirma antes:
  // después no se puede volver a ver.
  async function finishBridgeKey() {
    if (!copied && !(await ask({ title: s.confirmCloseBridgeKey, detail: s.confirmCloseBridgeKeyDetail, action: s.closeBridgeKeyAnyway, dismiss: s.backToBridgeKey }))) return;
    setNewApiKey(null);
    setCopied(false);
    setCopyFailed(false);
  }

  const failedNote = (
    <p role="alert" className="text-sm text-danger-700 mt-3">
      {t.orders.actionFailed}
    </p>
  );
  const stationOptions = (
    <>
      <option value="">{s.noStation}</option>
      {stations.map((st) => (
        <option key={st.id} value={st.id}>
          {st.name}
        </option>
      ))}
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      <DashboardCard>
        <h2 className="text-base font-semibold text-brand mb-1">{s.title}</h2>
        <p className="text-sm text-ink/70 mb-5">{s.subtitle}</p>

        {/* Estaciones */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <ChefHat size={16} aria-hidden /> {s.stationsTitle}
          </h3>
          {!addingStation && (
            <Button variant="secondary" onClick={() => setAddingStation(true)}>
              <Plus size={16} aria-hidden /> {s.addStation}
            </Button>
          )}
        </div>

        {stations.length > 0 && <p className="text-xs text-ink/70 mb-2">{s.ticketStyleHelp}</p>}
        <div className="flex flex-col gap-2">
          {stations.map((st) => (
            <div key={st.id} className="border border-brand/10 rounded-lg py-2 pl-3 pr-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <div className="flex items-center min-w-0 flex-1">
                {editingStationId === st.id ? (
                  <Input
                    autoFocus
                    maxLength={60}
                    aria-label={s.editStation(st.name)}
                    defaultValue={st.name}
                    onBlur={(e) => renameStation(st, e.target.value)}
                    onKeyDown={(e) => {
                      // Enter guarda y Escape deja el nombre como estaba.
                      if (e.key === "Escape") e.currentTarget.value = st.name;
                      if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                    }}
                    className="max-w-[14rem]"
                  />
                ) : (
                  <>
                    <span className="min-w-0 break-words mr-1 text-sm font-semibold">{st.name}</span>
                    <IconButton onClick={() => setEditingStationId(st.id)} label={s.editStation(st.name)}>
                      <Pencil size={15} aria-hidden />
                    </IconButton>
                  </>
                )}
              </div>
              {/* En celular pasa a una segunda línea, debajo del nombre. */}
              <div className="order-last sm:order-none w-full sm:w-72 pr-1.5 sm:pr-0">
                <Select aria-label={s.ticketStyleLabel(st.name)} value={ticketStyleFor(st)} onChange={(e) => updateTicketStyle(st, e.target.value)}>
                  <option value="KITCHEN">{s.ticketKitchen}</option>
                  <option value="FULL">{s.ticketFull}</option>
                </Select>
              </div>
              <IconButton onClick={() => deleteStation(st)} label={s.deleteStation(st.name)} tone="danger">
                <Trash2 size={15} aria-hidden />
              </IconButton>
            </div>
          ))}
          {stations.length === 0 && !addingStation && <p className="text-sm text-ink/70">{s.noStations}</p>}
        </div>

        {addingStation && (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              createStation();
            }}
            className="mt-3 flex flex-col sm:flex-row sm:items-end gap-3"
          >
            <div className="sm:w-72">
              <Field label={s.stationNameLabel}>
                <Input
                  autoFocus
                  maxLength={60}
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                  placeholder={s.stationNamePlaceholder}
                />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={!stationName.trim()} className="flex-auto">
                {t.orders.save}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setAddingStation(false);
                  setStationName("");
                  setFailed(null);
                }}
                className="flex-auto"
              >
                {t.common.cancel}
              </Button>
            </div>
          </form>
        )}
        {failed === "stations" && failedNote}
      </DashboardCard>

      <DashboardCard>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <PrinterIcon size={16} aria-hidden /> {s.printersTitle}
          </h3>
          {!addingPrinter && (
            <Button variant="secondary" onClick={() => setAddingPrinter(true)}>
              <Plus size={16} aria-hidden /> {s.addPrinter}
            </Button>
          )}
        </div>

        {printers.length === 0 && !addingPrinter && <p className="text-sm text-ink/70">{s.noPrinters}</p>}

        {printers.length > 0 && (
          <div className="flex flex-col gap-2">
            {printers.map((p) => (
              <div key={p.id} className="border border-brand/10 rounded-lg py-2 pl-3 pr-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                <div className="min-w-0 flex-1 break-words">
                  <p className="text-sm font-semibold">{p.name}</p>
                  <p className="text-xs text-ink/70">
                    {p.ipAddress}:{p.port}
                  </p>
                </div>
                {/* En celular pasan a una segunda línea, debajo del nombre. */}
                <div className="order-last sm:order-none w-full sm:w-auto flex flex-wrap items-center gap-x-3 gap-y-1 pr-1.5 sm:pr-0">
                  <Checkbox checked={p.printsReceipts} onChange={(e) => togglePrinterReceipts(p.id, e.target.checked)}>
                    {s.printsReceipts}
                  </Checkbox>
                  <div className="flex-1 min-w-[7.5rem] sm:flex-none sm:w-44">
                    <Select
                      aria-label={s.printerStation(p.name)}
                      value={p.stationId ?? ""}
                      onChange={(e) => updatePrinterStation(p.id, e.target.value)}
                    >
                      {stationOptions}
                    </Select>
                  </div>
                </div>
                <IconButton onClick={() => deletePrinter(p)} label={s.deletePrinter(p.name)} tone="danger">
                  <Trash2 size={16} aria-hidden />
                </IconButton>
              </div>
            ))}
          </div>
        )}

        {addingPrinter && (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              createPrinter();
            }}
            className="mt-3 border border-brand/10 rounded-lg p-3 sm:p-4 flex flex-col gap-3"
          >
            <Field label={s.printerNameLabel}>
              <Input
                autoFocus
                maxLength={60}
                value={printerForm.name}
                onChange={(e) => setPrinterForm({ ...printerForm, name: e.target.value })}
                placeholder={s.printerNamePlaceholder}
              />
            </Field>
            <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
              <Field label={s.printerIpLabel}>
                <Input
                  inputMode="decimal"
                  maxLength={45}
                  value={printerForm.ipAddress}
                  onChange={(e) => setPrinterForm({ ...printerForm, ipAddress: e.target.value })}
                  placeholder={s.printerIpPlaceholder}
                />
              </Field>
              <Field label={s.printerPortLabel}>
                <Input
                  inputMode="numeric"
                  maxLength={5}
                  value={printerForm.port}
                  onChange={(e) => setPrinterForm({ ...printerForm, port: e.target.value })}
                  placeholder={s.printerPortPlaceholder}
                />
              </Field>
            </div>
            <Field label={s.stationLabel}>
              <Select value={printerForm.stationId} onChange={(e) => setPrinterForm({ ...printerForm, stationId: e.target.value })}>
                {stationOptions}
              </Select>
            </Field>
            <div className="flex flex-wrap gap-2 mt-1">
              <Button
                type="submit"
                disabled={!printerForm.name.trim() || !printerForm.ipAddress.trim()}
                className="flex-auto sm:flex-none sm:px-6"
              >
                {t.orders.save}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setAddingPrinter(false);
                  setPrinterForm({ name: "", ipAddress: "", port: "9100", stationId: "" });
                  setFailed(null);
                }}
                className="flex-auto sm:flex-none"
              >
                {t.common.cancel}
              </Button>
            </div>
          </form>
        )}
        {failed === "printers" && failedNote}
      </DashboardCard>

      <DashboardCard>
        <h3 className="text-sm font-semibold mb-1">{s.routingTitle}</h3>
        <p className="text-sm text-ink/70 mb-3">{s.routingSubtitle}</p>

        {categories.length === 0 ? (
          <p className="text-sm text-ink/70">{s.noCategories}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {categories.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3">
                <span className="text-sm min-w-0 break-words">{c.name}</span>
                <div className="w-40 sm:w-52 shrink-0">
                  <Select
                    aria-label={s.categoryStation(c.name)}
                    value={c.stationId ?? ""}
                    onChange={(e) => updateCategoryStation(c.id, e.target.value)}
                    disabled={savingRouting === c.id}
                  >
                    {stationOptions}
                  </Select>
                </div>
              </div>
            ))}
          </div>
        )}
        {failed === "routing" && failedNote}
      </DashboardCard>

      <DashboardCard>
        <h3 className="text-sm font-semibold mb-1 flex items-center gap-2">
          <KeyRound size={16} aria-hidden /> {s.bridgeTitle}
        </h3>
        <p className="text-sm text-ink/70 mb-4">{s.bridgeSubtitle}</p>

        {newApiKey ? (
          <div className="border border-brand/15 rounded-lg p-3 sm:p-4">
            <p role="status" className="text-sm font-semibold text-brand flex items-center gap-2">
              <Check size={16} aria-hidden className="shrink-0" /> {s.bridgeKeySaved}
            </p>
            <p className="text-sm text-ink/70 mt-1 mb-3">{s.bridgeKeyNextSteps}</p>
            <ol className="list-decimal pl-5 text-sm space-y-3">
              <li>
                {s.bridgeStepCopy}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 mt-2">
                  <code className="flex-1 min-w-0 break-all text-xs bg-surface rounded-lg px-3 py-2">{newApiKey}</code>
                  <Button variant={copied ? "secondary" : "primary"} onClick={copyBridgeKey} className="shrink-0">
                    {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
                    <span aria-live="polite">{copied ? s.copied : s.copy}</span>
                  </Button>
                </div>
                {copyFailed && (
                  <p role="alert" className="text-sm text-danger-700 mt-1">
                    {s.copyFailed}
                  </p>
                )}
              </li>
              <li>{s.bridgeStepOpen}</li>
              <li>{s.bridgeStepPaste}</li>
            </ol>
            <p className="text-sm font-semibold text-warning-800 bg-warning-50 border border-warning-300 rounded-lg px-3 py-2 mt-3">
              {s.bridgeKeyShownOnce}
            </p>
            <Button variant={copied ? "primary" : "secondary"} onClick={finishBridgeKey} className="mt-3 w-full sm:w-auto sm:px-8">
              {s.bridgeKeyDone}
            </Button>
          </div>
        ) : (
          <>
            <p className="text-sm text-ink/70 mb-3">{bridgeConfigured ? s.bridgeConfigured : s.bridgeNotConfigured}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant={bridgeConfigured ? "secondary" : "primary"} onClick={generateBridgeKey} disabled={bridgeBusy}>
                {bridgeConfigured ? s.regenerateBridgeKey : s.generateBridgeKey}
              </Button>
              {bridgeConfigured && (
                <Button variant="quietDanger" onClick={revokeBridgeKey} disabled={bridgeBusy}>
                  {s.revokeBridgeKey}
                </Button>
              )}
            </div>
          </>
        )}
        {failed === "bridge" && failedNote}
      </DashboardCard>
    </div>
  );
}
