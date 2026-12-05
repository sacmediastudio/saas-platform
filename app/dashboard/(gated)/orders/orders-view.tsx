"use client";

import { useState } from "react";
import { Check, Bike, Store, MapPin, Zap, Printer as PrinterIcon, Utensils, X, ShoppingBag } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import { formatCurrency } from "@/lib/currency";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import DialogA11y from "@/components/use-dialog-a11y";
import PageHeader from "@/components/page-header";
import { useConfirm } from "@/components/confirm-dialog";
import { Button, IconButton, focusRing } from "@/components/button";
import Field, { Checkbox, Input } from "@/components/field";

interface Settings {
  orderingEnabled: boolean;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFee: number | null;
  minDeliveryAmount: number | null;
  ordersAutoAccept: boolean;
  ordersAutoPrint: boolean;
}
interface OrderItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
}
interface Order {
  id: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  fulfillment: "PICKUP" | "DELIVERY" | "DINE_IN" | "TAKEOUT";
  paidAt: string | null;
  deliveryAddress: string | null;
  notes: string | null;
  status: "NEW" | "ACCEPTED" | "PREPARING" | "READY" | "REJECTED" | "COMPLETED" | "CANCELLED";
  subtotal: number;
  deliveryFee: number;
  total: number;
  createdAt: string;
  locationName: string | null;
  items: OrderItem[];
}

export default function OrdersView({
  initialSettings,
  currency,
  initialOrders,
  ordersModuleEnabled,
}: {
  initialSettings: Settings;
  currency: string;
  initialOrders: Order[];
  ordersModuleEnabled: boolean;
}) {
  const { t } = useDashboardLang();
  const ask = useConfirm();
  const [settings, setSettings] = useState(initialSettings);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [orders, setOrders] = useState(initialOrders);
  const [tab, setTab] = useState<"active" | "history">("active");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [etaModalOrder, setEtaModalOrder] = useState<Order | null>(null);
  const [etaMinutes, setEtaMinutes] = useState("20");
  const [etaError, setEtaError] = useState(false);
  // Dónde falló la última acción, para avisar justo ahí.
  const [failed, setFailed] = useState<"settings" | "orders" | "eta" | null>(null);

  const STATUS_META: Record<Order["status"], { label: string; className: string }> = {
    NEW: { label: t.orders.statusPending, className: "bg-warning-50 text-warning-700" },
    ACCEPTED: { label: t.orders.statusConfirmed, className: "bg-info-50 text-info-700" },
    PREPARING: { label: t.orders.statusPreparing, className: "bg-info-50 text-info-700" },
    READY: { label: t.orders.statusReady, className: "bg-success-50 text-success-700" },
    REJECTED: { label: t.orders.statusRejected, className: "bg-danger-50 text-danger-700" },
    COMPLETED: { label: t.orders.statusCompleted, className: "bg-surface text-ink" },
    CANCELLED: { label: t.orders.statusCancelled, className: "bg-danger-50 text-danger-700" },
  };

  // Esta vista (el dashboard "clásico" de Pedidos) todavía no ofrece
  // Preparando/Rechazar como pasos manuales — esos los introduce el
  // tablero en vivo de Zertoo Orders (Fase 1). Acá solo se necesita que
  // el tipo cubra los 7 estados reales del enum.
  const NEXT_ACTION: Partial<Record<Order["status"], { label: string; next: Order["status"] }>> = {
    NEW: { label: t.orders.confirm, next: "ACCEPTED" },
    ACCEPTED: { label: t.orders.markReady, next: "READY" },
    READY: { label: t.orders.complete, next: "COMPLETED" },
  };

  const activeOrders = orders.filter(
    (o) => o.status === "NEW" || o.status === "ACCEPTED" || o.status === "PREPARING" || o.status === "READY"
  );
  const historyOrders = orders.filter((o) => o.status === "COMPLETED" || o.status === "CANCELLED" || o.status === "REJECTED");
  const shown = tab === "active" ? activeOrders : historyOrders;

  async function handleSave() {
    setSaving(true);
    setSaved(false);
    setFailed(null);
    const res = await fetch("/api/tenant/ordering", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    }).catch(() => null);
    if (res?.ok) {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } else {
      setFailed("settings");
    }
    setSaving(false);
  }

  async function updateStatus(order: Order, status: Order["status"], extra?: { etaMinutes: number }) {
    setBusyId(order.id);
    setFailed(null);
    const res = await fetch(`/api/menu-orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, ...extra }),
    }).catch(() => null);
    if (res?.ok) {
      const { order: updated } = await res.json();
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: updated.status } : o)));
    } else {
      setFailed(extra ? "eta" : "orders");
    }
    setBusyId(null);
    return !!res?.ok;
  }

  // Confirmar pide primero cuántos minutos va a tardar — es lo que
  // deja avisarle al cliente "listo en 25 minutos" por WhatsApp. Las
  // demás transiciones (marcar listo, completar, cancelar) no
  // necesitan ese dato y se disparan directo.
  function handleAction(order: Order, action: { label: string; next: Order["status"] }) {
    if (action.next === "ACCEPTED") {
      setEtaMinutes("20");
      setEtaError(false);
      setFailed(null);
      setEtaModalOrder(order);
      return;
    }
    updateStatus(order, action.next);
  }

  async function confirmWithEta() {
    if (!etaModalOrder) return;
    const minutes = Math.round(Number(etaMinutes));
    if (!Number.isFinite(minutes) || minutes <= 0) {
      setEtaError(true);
      setFailed(null);
      return;
    }
    if (await updateStatus(etaModalOrder, "ACCEPTED", { etaMinutes: minutes })) setEtaModalOrder(null);
  }

  // Cancelar no se puede deshacer, así que siempre se pregunta antes.
  async function cancelOrder(order: Order) {
    const detail = [t.orders.confirmCancelDetail, order.fulfillment !== "DINE_IN" && t.orders.confirmCancelNoNotice]
      .filter(Boolean)
      .join(" ");
    const ok = await ask({
      title: t.orders.confirmCancel(order.customerName),
      detail,
      action: t.orders.confirmCancelAction,
      dismiss: t.orders.confirmCancelKeep,
      danger: true,
    });
    if (ok) await updateStatus(order, "CANCELLED");
  }

  const failedNote = (
    <p role="alert" className="text-sm text-danger-700">
      {t.orders.actionFailed}
    </p>
  );
  const tabClass = (selected: boolean) =>
    `flex-1 sm:flex-none min-h-11 px-4 rounded-lg text-sm font-semibold ${focusRing} ${
      selected ? "bg-brand text-white" : "bg-white text-brand border border-brand/25 hover:bg-surface"
    }`;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t.orders.title} subtitle={t.orders.subtitle} />

      <DashboardCard>
        <Checkbox checked={settings.orderingEnabled} onChange={(e) => setSettings({ ...settings, orderingEnabled: e.target.checked })}>
          <span className="font-semibold">{t.orders.activate}</span>
        </Checkbox>

        {settings.orderingEnabled && (
          <>
            <div className="flex flex-col mt-1 mb-2">
              <Checkbox checked={settings.pickupEnabled} onChange={(e) => setSettings({ ...settings, pickupEnabled: e.target.checked })}>
                <span className="flex items-center gap-2">
                  <Store size={16} className="shrink-0" aria-hidden /> {t.orders.pickup}
                </span>
              </Checkbox>
              <Checkbox checked={settings.deliveryEnabled} onChange={(e) => setSettings({ ...settings, deliveryEnabled: e.target.checked })}>
                <span className="flex items-center gap-2">
                  <Bike size={16} className="shrink-0" aria-hidden /> {t.orders.delivery}
                </span>
              </Checkbox>
            </div>

            {settings.deliveryEnabled && (
              <div className="grid grid-cols-2 gap-3 max-w-sm mb-4">
                <Field label={t.orders.deliveryFee}>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={settings.deliveryFee ?? ""}
                    onChange={(e) => setSettings({ ...settings, deliveryFee: e.target.value ? Number(e.target.value) : null })}
                    placeholder="0"
                  />
                </Field>
                <Field label={t.orders.minOrder}>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={settings.minDeliveryAmount ?? ""}
                    onChange={(e) => setSettings({ ...settings, minDeliveryAmount: e.target.value ? Number(e.target.value) : null })}
                    placeholder={t.orders.noMinimum}
                  />
                </Field>
              </div>
            )}

            <div className="flex flex-col pt-2 border-t border-brand/10">
              <Checkbox
                checked={settings.ordersAutoAccept}
                disabled={!ordersModuleEnabled}
                onChange={(e) => setSettings({ ...settings, ordersAutoAccept: e.target.checked })}
              >
                <span className="flex items-center gap-2">
                  <Zap size={16} className="shrink-0" aria-hidden /> {t.orders.stationsPrinters.autoAccept}
                </span>
              </Checkbox>
              <Checkbox
                checked={settings.ordersAutoPrint}
                disabled={!ordersModuleEnabled}
                onChange={(e) => setSettings({ ...settings, ordersAutoPrint: e.target.checked })}
              >
                <span className="flex items-center gap-2">
                  <PrinterIcon size={16} className="shrink-0" aria-hidden /> {t.orders.stationsPrinters.autoPrint}
                </span>
              </Checkbox>
              {!ordersModuleEnabled && (
                <p className="text-xs text-ink/70">{t.orders.stationsPrinters.autoTogglesLocked}</p>
              )}
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center gap-3 mt-4">
          <Button onClick={handleSave} disabled={saving} className="w-full sm:w-auto sm:px-6">
            {saving ? t.orders.saving : t.orders.save}
          </Button>
          {saved && (
            <span role="status" className="flex items-center gap-1 text-sm text-success-700">
              <Check size={14} aria-hidden /> {t.orders.saved}
            </span>
          )}
          {failed === "settings" && failedNote}
        </div>
      </DashboardCard>

      {settings.orderingEnabled && (
        <DashboardCard>
          <div className="flex gap-2 mb-4">
            <button type="button" onClick={() => setTab("active")} aria-pressed={tab === "active"} className={tabClass(tab === "active")}>
              {t.orders.active} ({activeOrders.length})
            </button>
            <button type="button" onClick={() => setTab("history")} aria-pressed={tab === "history"} className={tabClass(tab === "history")}>
              {t.orders.history}
            </button>
          </div>

          {failed === "orders" && <div className="mb-3">{failedNote}</div>}

          {shown.length === 0 && (
            <p className="text-sm text-ink/70">
              {tab === "active" ? t.orders.noActiveOrders : t.orders.noHistoryYet}
            </p>
          )}

          <div className="flex flex-col gap-3">
            {shown.map((order) => {
              const meta = STATUS_META[order.status];
              // READY ya no tiene "Completar" a secas: un pedido solo se cierra
              // al cobrarse, y el cobro se hace desde la app Zertoo Orders.
              // «Para llevar» puede estar pagado antes de entregarse.
              const paid = Boolean(order.paidAt);
              const open = order.status === "NEW" || order.status === "ACCEPTED" || order.status === "PREPARING" || order.status === "READY";
              const pendingPayment = order.status === "READY" && !paid;
              const action = pendingPayment ? undefined : (NEXT_ACTION[order.status] ?? (order.status === "PREPARING" && paid ? NEXT_ACTION.ACCEPTED : undefined));
              return (
                <div key={order.id} className="border border-brand/10 rounded-lg p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                    <div className="min-w-0 flex-1 break-words">
                      <p className="text-sm font-semibold">{order.customerName}</p>
                      <p className="text-xs text-ink/70">
                        {[order.customerEmail, order.customerPhone].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <span className={`text-xs px-2 py-1 rounded-lg font-medium ${meta.className}`}>{meta.label}</span>
                  </div>

                  {order.locationName && (
                    <div className="flex items-center gap-1.5 text-xs font-medium text-ink/70 mb-2">
                      <MapPin size={13} aria-hidden />
                      {order.locationName}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 text-xs text-ink/70 mb-2">
                    {order.fulfillment === "PICKUP" && (
                      <>
                        <Store size={13} aria-hidden /> {t.orders.pickupShort}
                      </>
                    )}
                    {order.fulfillment === "DELIVERY" && (
                      <>
                        <Bike size={13} aria-hidden /> {t.orders.delivery} — {order.deliveryAddress}
                      </>
                    )}
                    {order.fulfillment === "TAKEOUT" && (
                      <>
                        <ShoppingBag size={13} aria-hidden /> {t.orders.takeoutShort}
                      </>
                    )}
                    {order.fulfillment === "DINE_IN" && (
                      <>
                        <Utensils size={13} aria-hidden /> {t.orders.dineInShort} — {order.customerName}
                      </>
                    )}
                  </div>

                  <div className="text-sm mb-2">
                    {order.items.map((i) => (
                      <p key={i.id} className="text-ink/80">
                        {i.quantity}x {i.name}
                      </p>
                    ))}
                  </div>

                  {order.notes && (
                    <p className="text-xs text-ink/70 mb-2">
                      {t.orders.note}: {order.notes}
                    </p>
                  )}

                  <p className="text-sm font-bold mb-3">{formatCurrency(order.total, currency)}</p>

                  {pendingPayment && (
                    <div className="flex flex-col items-start gap-2">
                      {/* Es un aviso, no un botón: el cobro se hace en la app. */}
                      <p className="text-sm rounded-lg px-3 py-2 bg-warning-50 text-warning-800">{t.orders.paymentPending}</p>
                      <Button
                        variant="quietDanger"
                        onClick={() => cancelOrder(order)}
                        disabled={busyId === order.id}
                        className="-ml-2"
                      >
                        {t.orders.cancel}
                      </Button>
                    </div>
                  )}

                  {action && (
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => handleAction(order, action)} disabled={busyId === order.id} className="flex-1 sm:flex-none">
                        {action.label}
                      </Button>
                      {!(paid && open) && (
                        <Button variant="quietDanger" onClick={() => cancelOrder(order)} disabled={busyId === order.id}>
                          {t.orders.cancel}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </DashboardCard>
      )}

      {etaModalOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setEtaModalOrder(null)}
        >
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              confirmWithEta();
            }}
            className="w-full max-w-sm rounded-xl bg-white p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <DialogA11y onClose={() => setEtaModalOrder(null)} label={t.orders.etaModalTitle} />
            <div className="flex items-center justify-between gap-2 mb-1">
              <h2 className="text-base font-semibold text-brand">{t.orders.etaModalTitle}</h2>
              <IconButton onClick={() => setEtaModalOrder(null)} label={t.common.close} className="-mr-2">
                <X size={18} aria-hidden />
              </IconButton>
            </div>
            <p className="text-sm text-ink/70 mb-4">{t.orders.etaModalSubtitle}</p>
            <Field label={t.orders.etaMinutesLabel}>
              <Input
                type="number"
                inputMode="numeric"
                min="1"
                max="180"
                value={etaMinutes}
                onChange={(e) => {
                  setEtaMinutes(e.target.value);
                  setEtaError(false);
                }}
                placeholder={t.orders.etaPlaceholder}
                aria-invalid={etaError}
                autoFocus
              />
            </Field>
            {etaError && (
              <p role="alert" className="text-sm text-danger-700 mt-2">
                {t.orders.etaInvalid}
              </p>
            )}
            {failed === "eta" && <div className="mt-2">{failedNote}</div>}
            <div className="flex flex-wrap justify-end gap-2 mt-5">
              <Button variant="secondary" onClick={() => setEtaModalOrder(null)} className="flex-auto">
                {t.orders.etaCancel}
              </Button>
              <Button type="submit" disabled={busyId === etaModalOrder.id} className="flex-auto">
                {t.orders.etaSend}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
