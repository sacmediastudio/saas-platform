"use client";

import { useState } from "react";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { serverErrorText } from "@/lib/server-error-text";
import { Button } from "@/components/button";
import Field, { Input } from "@/components/field";

type Step = "idle" | "editing" | "codeSent";

export default function AccountEmailSection({
  initialEmail,
  initialPendingEmail,
}: {
  initialEmail: string;
  initialPendingEmail: string | null;
}) {
  const { t } = useDashboardLang();
  const [email, setEmail] = useState(initialEmail);
  const [pendingEmail, setPendingEmail] = useState(initialPendingEmail);
  const [step, setStep] = useState<Step>(pendingEmail ? "codeSent" : "idle");
  const [newEmail, setNewEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleRequestChange() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/account/email-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newEmail, currentPassword }),
      });
      if (!res.ok) {
        setError(await serverErrorText(res, t.serverErrors, t.settingsForm.genericError));
        return;
      }
      const body = await res.json();
      setPendingEmail(body.pendingEmail);
      setStep("codeSent");
      setCurrentPassword("");
    } catch {
      setError(t.settingsForm.genericError);
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmCode() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/account/email-change/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!res.ok) {
        setError(await serverErrorText(res, t.serverErrors, t.settingsForm.genericError));
        return;
      }
      const body = await res.json();
      setEmail(body.email);
      setPendingEmail(null);
      setStep("idle");
      setNewEmail("");
      setCode("");
      setInfo(t.settingsForm.accountEmailChanged);
      setTimeout(() => setInfo(null), 4000);
    } catch {
      setError(t.settingsForm.genericError);
    } finally {
      setLoading(false);
    }
  }

  async function handleCancelPending() {
    setError(null);
    setLoading(true);
    try {
      await fetch("/api/account/email-change", { method: "DELETE" });
      setPendingEmail(null);
      setStep("idle");
      setNewEmail("");
      setCode("");
    } catch {
      setError(t.settingsForm.genericError);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mb-8">
      <h2 className="text-base font-semibold text-brand mb-3">{t.settingsForm.accountSection}</h2>
      <div className="flex flex-col items-start gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-ink">{t.settingsForm.currentEmailLabel}</span>
          <span className="text-sm break-all">{email}</span>
        </div>

        {step === "idle" && (
          <Button variant="secondary" onClick={() => setStep("editing")}>
            {t.settingsForm.changeEmailButton}
          </Button>
        )}

        {step === "editing" && (
          <div className="flex w-full flex-col gap-3 max-w-sm">
            <Field label={t.settingsForm.newEmailLabel}>
              <Input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            </Field>
            <Field label={t.settingsForm.currentPasswordLabel}>
              <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={handleRequestChange} disabled={loading || !newEmail || !currentPassword}>
                {loading ? "..." : t.settingsForm.sendCodeButton}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setStep("idle");
                  setNewEmail("");
                  setCurrentPassword("");
                  setError(null);
                }}
              >
                {t.settingsForm.cancelButton}
              </Button>
            </div>
          </div>
        )}

        {step === "codeSent" && pendingEmail && (
          <div className="flex w-full flex-col gap-3 max-w-sm">
            <p className="text-sm text-ink/70">{t.settingsForm.codeSentMessage(pendingEmail)}</p>
            <Field label={t.settingsForm.codeLabel}>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                maxLength={6}
                className="tracking-[0.3em]"
              />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={handleConfirmCode} disabled={loading || code.length !== 6}>
                {loading ? "..." : t.settingsForm.confirmCodeButton}
              </Button>
              <Button variant="secondary" onClick={handleCancelPending} disabled={loading}>
                {t.settingsForm.cancelButton}
              </Button>
            </div>
          </div>
        )}

        {error && <p role="alert" className="text-danger-600 text-sm">{error}</p>}
        {info && <p role="status" className="text-success-700 text-sm">{info}</p>}
      </div>
    </div>
  );
}
