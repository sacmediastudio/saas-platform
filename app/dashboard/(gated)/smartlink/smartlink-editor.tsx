"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import TrendStatCard from "@/components/trend-stat-card";
import DashboardCard from "@/components/dashboard-card";
import PublicLinkRow from "@/components/public-link-row";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { usePublicUrl } from "@/lib/use-public-url";
import DialogA11y from "@/components/use-dialog-a11y";
import { useConfirm } from "@/components/confirm-dialog";
import PageHeader from "@/components/page-header";
import { Button, IconButton } from "@/components/button";
import Field, { Input, Select } from "@/components/field";
import { serverErrorText } from "@/lib/server-error-text";
import { linkDestination, linkProblem } from "@/lib/smartlink-links";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  ArrowUp,
  ArrowDown,
  Globe,
  MessageCircle,
  Phone,
  Instagram,
  Facebook,
  Youtube,
  Linkedin,
  MapPin,
  Link2,
  Contact,
  Apple,
  Play,
} from "lucide-react";

type LinkType =
  | "WEBSITE"
  | "WHATSAPP"
  | "PHONE"
  | "INSTAGRAM"
  | "FACEBOOK"
  | "TIKTOK"
  | "TWITTER"
  | "YOUTUBE"
  | "LINKEDIN"
  | "MAPS"
  | "VCARD"
  | "APP_STORE"
  | "PLAY_STORE"
  | "CUSTOM";

interface SmartLinkItem {
  id: string;
  type: LinkType;
  label: string;
  value: string | null;
  sortOrder: number;
  clickCount: number;
}

const TYPE_ICONS: Record<LinkType, typeof Globe> = {
  WEBSITE: Globe,
  WHATSAPP: MessageCircle,
  PHONE: Phone,
  INSTAGRAM: Instagram,
  FACEBOOK: Facebook,
  TIKTOK: Link2,
  TWITTER: Link2,
  YOUTUBE: Youtube,
  LINKEDIN: Linkedin,
  MAPS: MapPin,
  VCARD: Contact,
  APP_STORE: Apple,
  PLAY_STORE: Play,
  CUSTOM: Link2,
};

export default function SmartLinkEditor({
  tenant,
  initialItems,
  viewsLast7Days,
  viewsChangePercent,
  totalViews,
}: {
  tenant: { name: string; slug: string; logoUrl: string | null };
  initialItems: SmartLinkItem[];
  viewsLast7Days: number;
  viewsChangePercent: number | null;
  totalViews: number;
}) {
  const { t } = useDashboardLang();
  const s = t.smartlink;
  const ask = useConfirm();
  // La lista se guarda siempre en el orden en que se muestra.
  const [items, setItems] = useState(initialItems);
  const [modal, setModal] = useState<{ mode: "create" | "edit"; item?: SmartLinkItem } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; action: "order" | "delete" } | null>(null);
  // Mientras se guarda un orden no se acepta otro cambio. No se desactivan los
  // botones para no perder el foco del teclado.
  const ordering = useRef(false);

  const publicUrl = usePublicUrl(`/link/${tenant.slug}`);

  async function deleteItem(item: SmartLinkItem) {
    if (!(await ask({ title: s.confirmDelete(item.label), action: t.dialog.delete, danger: true }))) return;
    setDeleting(item.id);
    setFailed(null);
    const res = await fetch(`/api/smartlink-items/${item.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) setItems((prev) => prev.filter((i) => i.id !== item.id));
    else setFailed({ id: item.id, action: "delete" });
    setDeleting(null);
  }

  async function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (ordering.current || target < 0 || target >= items.length) return;
    ordering.current = true;
    setFailed(null);

    const previous = items;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);

    const res = await fetch("/api/smartlink-items/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: next.map((i) => i.id) }),
    }).catch(() => null);
    if (!res?.ok) {
      setItems(previous);
      setFailed({ id: previous[index].id, action: "order" });
    }
    ordering.current = false;
  }

  const totalClicks = items.reduce((sum, i) => sum + i.clickCount, 0);
  const clicksByType = new Map<LinkType, number>();
  for (const item of items) {
    if (item.clickCount > 0) clicksByType.set(item.type, (clicksByType.get(item.type) ?? 0) + item.clickCount);
  }
  const countText = (type: LinkType, n: number) => (type === "VCARD" ? s.downloadsCount(n) : s.clicksCount(n));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={s.title}
        subtitle={
          <>
            {s.editInSettingsBefore}
            <Link href="/dashboard/settings" className="underline hover:text-brand">
              {t.nav.settings}
            </Link>
            .
          </>
        }
        actions={
          <Button onClick={() => setModal({ mode: "create" })} className="w-full sm:w-auto">
            <Plus size={16} aria-hidden />
            {s.addLink}
          </Button>
        }
      />

      <DashboardCard>
        <PublicLinkRow
          title={s.publicLink}
          url={publicUrl}
          hint={s.publicLinkHint}
          copyLabel={s.copyLink}
          copiedText={s.linkCopied}
          qr
        />
        <div className="grid grid-cols-3 divide-x divide-brand/10 mt-6">
          <TrendStatCard label={s.totalViews} value={totalViews} />
          <TrendStatCard label={s.views7d} value={viewsLast7Days} changePercent={viewsChangePercent} />
          <TrendStatCard label={s.totalClicks} value={totalClicks} />
        </div>
      </DashboardCard>

      <DashboardCard>
        <h2 className="text-base font-semibold text-brand mb-1">{s.linksTitle}</h2>
        <p className="text-sm text-ink/70 mb-4">{items.length === 0 ? s.empty : s.linksHint}</p>

        {items.length > 0 && (
          <ul className="border border-brand/10 rounded-lg divide-y divide-brand/10">
            {items.map((item, index) => {
              const Icon = TYPE_ICONS[item.type];
              const typeName = t.smartlinkTypes[item.type].label;
              const details = [
                typeName === item.label ? null : typeName,
                item.type === "VCARD" ? null : item.value?.replace(/^https?:\/\//i, ""),
              ]
                .filter(Boolean)
                .join(" · ");
              const broken = item.type !== "VCARD" && linkDestination(item.type, item.value) === null;
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 sm:px-4 py-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1 basis-60">
                    <Icon size={18} className="text-brand shrink-0 mt-0.5" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold break-words">{item.label}</p>
                      {details && <p className="text-xs text-ink/70 truncate">{details}</p>}
                      <p className="text-xs text-ink/70 mt-0.5">{countText(item.type, item.clickCount)}</p>
                      {broken && <p className="text-sm text-danger-700 mt-1">{s.brokenLink}</p>}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1 w-full sm:w-auto">
                    <IconButton onClick={() => move(index, -1)} disabled={index === 0} label={s.moveUp(item.label)}>
                      <ArrowUp size={16} aria-hidden />
                    </IconButton>
                    <IconButton
                      onClick={() => move(index, 1)}
                      disabled={index === items.length - 1}
                      label={s.moveDown(item.label)}
                    >
                      <ArrowDown size={16} aria-hidden />
                    </IconButton>
                    <IconButton onClick={() => setModal({ mode: "edit", item })} label={s.editLink(item.label)}>
                      <Pencil size={16} aria-hidden />
                    </IconButton>
                    <IconButton
                      onClick={() => deleteItem(item)}
                      disabled={deleting === item.id}
                      label={s.deleteLink(item.label)}
                      tone="danger"
                    >
                      <Trash2 size={16} aria-hidden />
                    </IconButton>
                  </div>
                  {failed?.id === item.id && (
                    <p role="alert" className="w-full text-sm text-danger-700">
                      {failed.action === "order" ? s.orderFailed : s.deleteFailed}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DashboardCard>

      {clicksByType.size > 0 && (
        <DashboardCard>
          <h2 className="text-base font-semibold text-brand mb-4">{s.clicksByType}</h2>
          <ul className="border border-brand/10 rounded-lg divide-y divide-brand/10">
            {[...clicksByType]
              .sort((a, b) => b[1] - a[1])
              .map(([type, count]) => {
                const Icon = TYPE_ICONS[type];
                return (
                  <li key={type} className="flex items-center gap-3 px-3 sm:px-4 py-3">
                    <Icon size={18} className="text-brand shrink-0" aria-hidden />
                    <span className="text-sm flex-1 min-w-0 break-words">{t.smartlinkTypes[type].label}</span>
                    <span className="text-sm font-semibold shrink-0">{countText(type, count)}</span>
                  </li>
                );
              })}
          </ul>
        </DashboardCard>
      )}

      {modal && (
        <LinkModal
          mode={modal.mode}
          item={modal.item}
          onClose={() => setModal(null)}
          onCreated={(item) => setItems((prev) => [...prev, item])}
          onUpdated={(item) => setItems((prev) => prev.map((i) => (i.id === item.id ? item : i)))}
        />
      )}
    </div>
  );
}

function LinkModal({
  mode,
  item,
  onClose,
  onCreated,
  onUpdated,
}: {
  mode: "create" | "edit";
  item?: SmartLinkItem;
  onClose: () => void;
  onCreated: (item: SmartLinkItem) => void;
  onUpdated: (item: SmartLinkItem) => void;
}) {
  const { t } = useDashboardLang();
  const m = t.smartlinkModal;
  const [type, setType] = useState<LinkType>(item?.type ?? "WEBSITE");
  const [label, setLabel] = useState(item?.label ?? t.smartlinkTypes.WEBSITE.label);
  // Un enlace guardado sin "https://" se muestra ya completo, listo para guardar.
  const [value, setValue] = useState(() => {
    const stored = item?.value ?? "";
    if (!item || linkProblem(item.type, stored) !== "address") return stored;
    return linkDestination(item.type, stored) ?? stored;
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const info = t.smartlinkTypes[type];
  const isNumber = type === "WHATSAPP" || type === "PHONE";
  const title = mode === "create" ? m.titleCreate : m.titleEdit;

  function changeType(next: LinkType) {
    // El texto propuesto cambia con el tipo, salvo que ya se haya escrito otro.
    if (!label.trim() || label === t.smartlinkTypes[type].label) setLabel(t.smartlinkTypes[next].label);
    setType(next);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!label.trim()) return setError(m.labelRequired);
    const problem = linkProblem(type, value);
    if (problem) {
      return setError(problem === "phone" ? t.serverErrors.invalidLinkPhone : t.serverErrors.invalidLinkAddress);
    }

    setSaving(true);
    const fields = { label: label.trim(), value: type === "VCARD" ? "" : value.trim() };
    const res = await fetch(mode === "create" ? "/api/smartlink-items" : `/api/smartlink-items/${item!.id}`, {
      method: mode === "create" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(mode === "create" ? { type, ...fields } : fields),
    }).catch(() => null);

    if (!res?.ok) {
      setError(res ? await serverErrorText(res, t.serverErrors, t.smartlink.saveLinkFailed) : m.connectionFailed);
      setSaving(false);
      return;
    }

    const { item: saved } = await res.json();
    if (mode === "create") onCreated(saved);
    else onUpdated(saved);
    onClose();
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
      <div className="bg-white border border-brand/10 rounded-xl w-full max-w-sm p-5 max-h-[90vh] overflow-y-auto">
        <DialogA11y onClose={onClose} label={title} />
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-semibold">{title}</h2>
          <IconButton onClick={onClose} label={t.common.close} className="-mr-2">
            <X size={20} aria-hidden />
          </IconButton>
        </div>

        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
          {mode === "create" ? (
            <Field label={m.type}>
              <Select value={type} onChange={(e) => changeType(e.target.value as LinkType)}>
                {(Object.keys(TYPE_ICONS) as LinkType[]).map((key) => (
                  <option key={key} value={key}>
                    {t.smartlinkTypes[key].label}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <p className="text-sm text-ink/70">
              {m.type}: <span className="font-medium text-ink">{info.label}</span>
            </p>
          )}

          <Field label={m.label}>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} />
          </Field>

          {type === "VCARD" ? (
            <p className="text-sm text-ink/70">{info.helper}</p>
          ) : (
            <Field label={isNumber ? m.number : m.address} hint={info.helper}>
              <Input
                value={value}
                onChange={(e) => setValue(e.target.value)}
                inputMode={isNumber ? "tel" : "url"}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder={info.placeholder}
              />
            </Field>
          )}

          {error && (
            <p role="alert" className="text-sm text-danger-700">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onClose} className="flex-auto">
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={saving} className="flex-auto">
              {saving ? t.common.saving : mode === "create" ? t.common.add : t.common.save}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
