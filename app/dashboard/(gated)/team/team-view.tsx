"use client";

import { useState } from "react";
import { Plus, Trash2, X, Copy, Check, Settings2, KeyRound } from "lucide-react";
import DashboardCard from "@/components/dashboard-card";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { PERMISSION_KEYS, PERMISSION_MODULE_DEPENDENCY, type PermissionKey } from "@/lib/permissions";
import type { ModuleType } from "@/lib/modules";
import DialogA11y from "@/components/use-dialog-a11y";
import { useConfirm } from "@/components/confirm-dialog";
import PageHeader from "@/components/page-header";
import { Button, IconButton } from "@/components/button";
import Field, { Input } from "@/components/field";
import Switch from "@/components/switch";

interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: "OWNER" | "STAFF";
  permissions: string[];
  createdAt: string | Date;
  hasPin: boolean;
}

export default function TeamView({
  initialStaff,
  currentUserId,
  enabledModules,
}: {
  initialStaff: StaffMember[];
  currentUserId: string;
  enabledModules: ModuleType[];
}) {
  const { t } = useDashboardLang();
  const ask = useConfirm();
  const [staff, setStaff] = useState(initialStaff);
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<{ email: string; url: string } | null>(null);
  const [editingPerms, setEditingPerms] = useState<StaffMember | null>(null);
  const [editingPin, setEditingPin] = useState<StaffMember | null>(null);

  const visibleKeys = PERMISSION_KEYS.filter((key) => {
    const dep = PERMISSION_MODULE_DEPENDENCY[key];
    return !dep || enabledModules.includes(dep);
  });

  async function removeStaff(member: StaffMember) {
    if (!(await ask({ title: t.team.confirmRemove(member.name), detail: t.team.confirmRemoveDetail, action: t.dialog.remove, danger: true }))) return;
    setBusy(member.id);
    const res = await fetch(`/api/tenant/staff/${member.id}`, { method: "DELETE" });
    if (res.ok) setStaff((list) => list.filter((s) => s.id !== member.id));
    setBusy(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t.team.title}
        subtitle={t.team.subtitle}
        actions={
          <Button onClick={() => setModalOpen(true)}>
            <Plus size={16} aria-hidden />
            {t.team.addMember}
          </Button>
        }
      />

      <DashboardCard>
        <div className="flex flex-col gap-2">
          {staff.map((member) => (
            <div
              key={member.id}
              className="flex flex-wrap items-center gap-x-3 border border-brand/10 rounded-lg pl-4 pr-2 py-1.5"
            >
              <div className="flex-1 min-w-[180px] py-1.5">
                <p className="text-sm font-semibold">
                  {member.name}
                  {member.id === currentUserId && <span className="text-ink/70 font-normal"> {t.team.you}</span>}
                </p>
                <p className="text-sm text-ink/70 mt-0.5 truncate">{member.email}</p>
              </div>
              {/* En pantallas angostas este grupo baja a una segunda línea. */}
              <div className="flex items-center gap-1 w-full sm:w-auto sm:ml-auto">
                <span
                  className={`text-xs font-semibold px-2 py-1 rounded-full mr-auto sm:mr-1 ${
                    member.role === "OWNER" ? "bg-brand/10 text-brand" : "bg-surface text-ink/70"
                  }`}
                >
                  {member.role === "OWNER" ? t.team.roleOwner : t.team.roleStaff}
                </span>
                <IconButton
                  onClick={() => setEditingPin(member)}
                  label={t.team.pinLabel}
                  title={member.hasPin ? t.team.pinConfigured : t.team.pinNotConfigured}
                  tone={member.hasPin ? "strong" : "neutral"}
                >
                  <KeyRound size={18} aria-hidden />
                </IconButton>
                {member.role === "STAFF" && (
                  <>
                    <IconButton onClick={() => setEditingPerms(member)} label={t.team.permissionsLabel}>
                      <Settings2 size={18} aria-hidden />
                    </IconButton>
                    <IconButton
                      onClick={() => removeStaff(member)}
                      disabled={busy === member.id}
                      label={t.team.removeLabel}
                      tone="danger"
                    >
                      <Trash2 size={18} aria-hidden />
                    </IconButton>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </DashboardCard>

      {modalOpen && (
        <InviteModal
          onClose={() => setModalOpen(false)}
          onCreated={(member, setPasswordUrl) => {
            setStaff((prev) => [...prev, member]);
            setInviteLink({ email: member.email, url: setPasswordUrl });
            setModalOpen(false);
          }}
        />
      )}

      {inviteLink && <InviteLinkModal email={inviteLink.email} url={inviteLink.url} onClose={() => setInviteLink(null)} />}

      {editingPerms && (
        <PermissionsModal
          member={editingPerms}
          visibleKeys={visibleKeys}
          onClose={() => setEditingPerms(null)}
          onSaved={(updated) => {
            // La respuesta no dice si hay PIN: se conserva lo que ya se sabía.
            setStaff((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
            setEditingPerms(null);
          }}
        />
      )}

      {editingPin && (
        <PinModal
          member={editingPin}
          onClose={() => setEditingPin(null)}
          onSaved={(hasPin) => {
            setStaff((prev) => prev.map((s) => (s.id === editingPin.id ? { ...s, hasPin } : s)));
            setEditingPin(null);
          }}
        />
      )}
    </div>
  );
}

function PinModal({
  member,
  onClose,
  onSaved,
}: {
  member: StaffMember;
  onClose: () => void;
  onSaved: (hasPin: boolean) => void;
}) {
  const { t } = useDashboardLang();
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setError(null);
    if (!/^\d{4}$/.test(pin)) {
      setError(t.team.pinInvalid);
      return;
    }
    setSaving(true);
    const res = await fetch(`/api/tenant/staff/${member.id}/pin`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    });
    if (res.ok) {
      onSaved(true);
      return;
    }
    let message = t.team.saveFailed;
    try {
      const body = await res.json();
      if (typeof body.error === "string") message = body.error;
    } catch {}
    setError(message);
    setSaving(false);
  }

  async function handleRemove() {
    setSaving(true);
    const res = await fetch(`/api/tenant/staff/${member.id}/pin`, { method: "DELETE" });
    if (res.ok) onSaved(false);
    setSaving(false);
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
      <div className="bg-white border border-brand/10 rounded-xl w-full max-w-sm p-5">
        <DialogA11y onClose={onClose} label={t.team.pinTitle} />
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{t.team.pinTitle}</h2>
          <IconButton onClick={onClose} label={t.common.cancel} className="-mr-2">
            <X size={20} aria-hidden />
          </IconButton>
        </div>
        <p className="text-sm text-ink/70 mb-4">{t.team.pinSubtitle(member.name)}</p>

        <Input
          aria-label={t.team.pinTitle}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
          inputMode="numeric"
          maxLength={4}
          placeholder="••••"
          className="text-center !text-lg tracking-[0.5em]"
        />

        {error && <p role="alert" className="text-danger-600 text-sm mt-2">{error}</p>}

        <div className="flex gap-2 mt-4">
          <Button variant="secondary" onClick={onClose} className="flex-auto">
            {t.common.cancel}
          </Button>
          <Button onClick={handleSave} disabled={saving || pin.length !== 4} className="flex-auto">
            {saving ? t.common.saving : t.common.save}
          </Button>
        </div>

        {member.hasPin && (
          <Button variant="quietDanger" onClick={handleRemove} disabled={saving} className="w-full mt-2">
            {t.team.pinRemove}
          </Button>
        )}
      </div>
    </div>
  );
}

function InviteModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (member: StaffMember, setPasswordUrl: string) => void;
}) {
  const { t } = useDashboardLang();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const res = await fetch("/api/tenant/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email }),
      });

      if (!res.ok) {
        let message = t.team.saveFailed;
        try {
          const body = await res.json();
          if (typeof body.error === "string") message = body.error;
        } catch {}
        setError(message);
        setSaving(false);
        return;
      }

      const body = await res.json();
      onCreated(body.staff, body.setPasswordUrl);
    } catch {
      setError(t.team.genericError);
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
      <div className="bg-white border border-brand/10 rounded-xl w-full max-w-sm p-5">
        <DialogA11y onClose={onClose} label={t.team.addTitle} />
        <div className="flex items-center justify-between gap-2 mb-2">
          <h2 className="text-base font-semibold">{t.team.addTitle}</h2>
          <IconButton onClick={onClose} label={t.common.cancel} className="-mr-2">
            <X size={20} aria-hidden />
          </IconButton>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <Field label={t.team.name}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
              placeholder={t.team.namePlaceholder}
            />
          </Field>

          <Field label={t.team.email}>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder={t.team.emailPlaceholder}
            />
          </Field>

          {error && <p role="alert" className="text-danger-600 text-sm">{error}</p>}

          <p className="text-xs text-ink/70">{t.team.addHint}</p>

          <div className="flex gap-2 mt-1">
            <Button variant="secondary" onClick={onClose} className="flex-auto">
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={saving} className="flex-auto">
              {saving ? t.team.saving : t.team.add}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

function InviteLinkModal({ email, url, onClose }: { email: string; url: string; onClose: () => void }) {
  const { t } = useDashboardLang();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
      <div className="bg-white border border-brand/10 rounded-xl w-full max-w-sm p-5">
        <DialogA11y onClose={onClose} label={t.team.inviteSentTitle} />
        <div className="flex items-center justify-between gap-2 mb-2">
          <h2 className="text-base font-semibold">{t.team.inviteSentTitle}</h2>
          <IconButton onClick={onClose} label={t.common.cancel} className="-mr-2">
            <X size={20} aria-hidden />
          </IconButton>
        </div>

        <p className="text-sm text-ink/70 mb-3">{t.team.inviteSentBody(email)}</p>

        <div className="flex items-center gap-2 bg-surface border border-brand/15 rounded-lg pl-3">
          <span className="text-xs text-ink/70 truncate flex-1">{url}</span>
          <IconButton onClick={copy} label={t.team.copyLink}>
            {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
          </IconButton>
        </div>

        <Button onClick={onClose} className="w-full mt-4">
          {t.common.close}
        </Button>
      </div>
    </div>
  );
}

function PermissionsModal({
  member,
  visibleKeys,
  onClose,
  onSaved,
}: {
  member: StaffMember;
  visibleKeys: readonly PermissionKey[];
  onClose: () => void;
  onSaved: (updated: StaffMember) => void;
}) {
  const { t } = useDashboardLang();
  const [selected, setSelected] = useState<Set<string>>(new Set(member.permissions));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(key: PermissionKey) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function handleSave() {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/tenant/staff/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: Array.from(selected) }),
      });
      if (!res.ok) {
        let message = t.team.saveFailed;
        try {
          const body = await res.json();
          if (typeof body.error === "string") message = body.error;
        } catch {}
        setError(message);
        setSaving(false);
        return;
      }
      const body = await res.json();
      onSaved(body.staff);
    } catch {
      setError(t.team.genericError);
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
      <div className="bg-white border border-brand/10 rounded-xl w-full max-w-sm p-5 max-h-[85vh] flex flex-col">
        <DialogA11y onClose={onClose} label={t.team.permissionsTitle} />
        <div className="flex items-center justify-between gap-2 shrink-0">
          <h2 className="text-base font-semibold">{t.team.permissionsTitle}</h2>
          <IconButton onClick={onClose} label={t.common.cancel} className="-mr-2">
            <X size={20} aria-hidden />
          </IconButton>
        </div>
        <p className="text-sm text-ink/70 mb-4 shrink-0">{t.team.permissionsSubtitle(member.name)}</p>

        <div className="flex flex-col overflow-y-auto -mx-1 px-1">
          {visibleKeys.map((key) => (
            <div key={key} className="py-1 border-b border-brand/[0.06] last:border-0">
              <Switch label={t.team.permissionLabels[key]} checked={selected.has(key)} onChange={() => toggle(key)} />
            </div>
          ))}
        </div>

        {error && <p role="alert" className="text-danger-600 text-sm mt-2 shrink-0">{error}</p>}

        <div className="flex gap-2 mt-4 shrink-0">
          <Button variant="secondary" onClick={onClose} className="flex-auto">
            {t.common.cancel}
          </Button>
          <Button onClick={handleSave} disabled={saving} className="flex-auto">
            {saving ? t.common.saving : t.common.save}
          </Button>
        </div>
      </div>
    </div>
  );
}
