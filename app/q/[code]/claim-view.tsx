"use client";

import { useEffect, useState } from "react";
import { Stamp, Gift } from "lucide-react";
import { getStoredLang, setStoredLang, type Lang } from "@/lib/i18n-auth";
import { publicTranslations } from "@/lib/i18n-public";
import LoyaltyStampProgress from "@/components/loyalty-stamp-progress";

interface Info {
  status: "ok" | "invalid" | "used" | "expired" | "refunded";
  businessName: string;
  logoUrl: string | null;
  visitsNeeded: number;
  reward: string;
  card: { cardId: string; customerName: string | null; stamps: number; consented: boolean } | null;
}

type Problem = "used" | "expired" | "refunded" | "invalid" | "already_today" | "too_many_attempts" | "generic";

export default function ClaimView({ code, slug }: { code: string; slug: string }) {
  // La misma clave que la pantalla de la caja: un solo reconocimiento por negocio.
  const storageKey = `zertoo_loyalty_${slug}`;
  const [info, setInfo] = useState<Info | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [asNew, setAsNew] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<{ cardId: string; stamps: number; justEarned: boolean; rewardSent?: boolean } | null>(null);
  const [lang, setLang] = useState<Lang>("es");
  useEffect(() => {
    setLang(getStoredLang());
  }, []);
  const t = publicTranslations[lang].loyaltyTap;
  const q = publicTranslations[lang].loyaltyClaim;

  useEffect(() => {
    const stored = window.localStorage.getItem(storageKey);
    fetch(`/api/public/loyalty/claim?code=${encodeURIComponent(code)}${stored ? `&cardId=${encodeURIComponent(stored)}` : ""}`)
      .then(async (res) => {
        const data = await res.json();
        if (data.error === "too_many_attempts") return setProblem("too_many_attempts");
        if (data.status !== "ok") return setProblem(data.status ?? "generic");
        setInfo(data);
      })
      .catch(() => setProblem("generic"));
  }, [code, storageKey]);

  const known = !asNew && info?.card ? info.card : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch("/api/public/loyalty/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(known ? { code, cardId: known.cardId, consent, lang } : { code, name, email, consent, lang }),
      });
      const data = await res.json();
      if (!res.ok) {
        const known = ["used", "expired", "refunded", "invalid", "already_today", "too_many_attempts"];
        setProblem(known.includes(data.error) ? data.error : "generic");
        return;
      }
      window.localStorage.setItem(storageKey, data.cardId);
      setDone(data);
    } catch {
      setProblem("generic");
    } finally {
      setSending(false);
    }
  }

  const problemText: Record<Problem, string> = {
    used: q.used,
    expired: q.expired,
    refunded: q.refunded,
    invalid: q.invalid,
    already_today: q.alreadyToday,
    too_many_attempts: t.tooManyAttempts,
    generic: t.genericError,
  };
  const wallet = (cardId: string) => (
    <>
      <a href={`/api/public/loyalty/${cardId}/apple-pass`} className="w-full mt-4 py-2.5 rounded-lg border border-neutral-300 text-sm font-semibold text-center block">
        {t.addToAppleWallet}
      </a>
      <a href={`/api/public/loyalty/${cardId}/google-pass`} className="w-full mt-2 py-2.5 rounded-lg border border-neutral-300 text-sm font-semibold text-center block">
        {t.addToGoogleWallet}
      </a>
    </>
  );

  return (
    <main className="max-w-sm mx-auto min-h-screen px-6 pt-12 pb-10 flex flex-col items-center">
      <div className="w-full flex justify-end mb-4">
        <div className="flex items-center rounded-full border border-neutral-300 px-0.5 py-0.5 text-[11px] font-bold">
          {(["es", "en"] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => {
                setLang(l);
                setStoredLang(l);
              }}
              className={`px-2 py-0.5 rounded-full transition-colors ${lang === l ? "bg-[#002D09] text-white" : ""}`}
            >
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {info?.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={info.logoUrl} alt={info.businessName} className="w-16 h-16 rounded-xl object-cover mb-4" />
      )}

      {!info && !problem && <p className="text-sm opacity-60 mt-8">{t.loading}</p>}

      {problem && (
        <>
          <Stamp size={32} className="mb-4 opacity-40" aria-hidden />
          <p role="alert" className="text-sm text-center opacity-70">
            {problemText[problem]}
          </p>
        </>
      )}

      {info && !problem && !done && (
        <form onSubmit={submit} className="w-full flex flex-col gap-3">
          <h1 className="text-lg font-semibold text-center">
            {known ? t.confirmQuestion(known.customerName ?? "") : q.title(info.businessName)}
          </h1>
          <p className="text-sm text-center opacity-60 mb-2">{q.reward(info.visitsNeeded, info.reward)}</p>
          {known ? (
            <LoyaltyStampProgress stamps={known.stamps} visitsNeeded={info.visitsNeeded} />
          ) : (
            <>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePlaceholder} aria-label={t.namePlaceholder} required autoComplete="name" className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 text-sm" />
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.emailPlaceholder} aria-label={t.emailPlaceholder} required autoComplete="email" className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 text-sm" />
            </>
          )}
          {!known?.consented && (
            <label className="flex items-start gap-2 text-xs opacity-70 mt-1">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
              <span>{q.consent(info.businessName)}</span>
            </label>
          )}
          <button type="submit" disabled={sending} className="w-full py-3 mt-1 rounded-lg bg-[#E7FF00] text-[#002D09] text-base font-bold disabled:opacity-50">
            {sending ? t.confirming : q.submit}
          </button>
          {known && (
            <button type="button" onClick={() => setAsNew(true)} className="text-xs underline opacity-60">
              {q.notMe}
            </button>
          )}
          <a href={`/privacidad?lang=${lang}`} className="text-xs text-center underline opacity-50">
            {q.privacy}
          </a>
        </form>
      )}

      {info && done && !problem && (
        <>
          <LoyaltyStampProgress stamps={done.stamps} visitsNeeded={info.visitsNeeded} />
          {done.justEarned ? (
            <div className="w-full mt-6 border border-neutral-200 rounded-xl p-5 text-center bg-[#E7FF00]/10">
              <Gift size={28} className="mx-auto mb-2" aria-hidden />
              <p className="text-base font-bold mb-1">{t.rewardEarnedTitle}</p>
              <p className="text-sm opacity-70">{done.rewardSent ? t.rewardSent : t.rewardEarnedSubtitle(info.reward)}</p>
            </div>
          ) : (
            <p className="text-base font-semibold mt-6">{t.successTitle}</p>
          )}
          {wallet(done.cardId)}
        </>
      )}
    </main>
  );
}
