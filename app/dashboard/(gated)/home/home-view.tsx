"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Plus, Upload, Lock, BarChart3 } from "lucide-react";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { usePublicUrl } from "@/lib/use-public-url";
import DashboardCard from "@/components/dashboard-card";
import TrendStatCard from "@/components/trend-stat-card";
import MenuLinkRow, { markMenuShared } from "@/components/menu-link-row";
import LinkQrModal from "@/components/link-qr-modal";
import OrderStatsPanel from "./order-stats-panel";

interface Checklist {
  category: boolean;
  dish: boolean;
  logo: boolean;
  cover: boolean;
  hours: boolean;
  eats: boolean;
  shared: boolean;
}

interface MenuStats {
  activeDishes: number;
  totalViews: number;
  viewsLast7Days: number;
  viewsChangePercent: number | null;
  avgRating: number | null;
}

const button =
  "inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-lg text-sm font-semibold text-center";
const limeButton = `${button} bg-[#E7FF00] text-[#002D09] hover:brightness-105`;
const lineButton = `${button} bg-white border border-[#002D09]/20 text-[#002D09] hover:bg-[#F7F8F4]`;

export default function HomeView({
  slug,
  currency,
  checklist,
  checklistHidden,
  menuStats,
  ordersModule,
  showOrderStats,
}: {
  slug: string;
  currency: string;
  checklist: Checklist | null;
  checklistHidden: boolean;
  menuStats: MenuStats | null;
  ordersModule: boolean;
  showOrderStats: boolean;
}) {
  const { t } = useDashboardLang();
  const router = useRouter();
  const publicUrl = usePublicUrl(`/menu/${slug}`);
  const [qrOpen, setQrOpen] = useState(false);
  const [hidden, setHidden] = useState(checklistHidden);
  const [hideError, setHideError] = useState(false);

  const profileDone = checklist ? checklist.logo && checklist.cover && checklist.hours : true;
  const missing = checklist
    ? [
        !checklist.logo && t.home.missingLogo,
        !checklist.cover && t.home.missingCover,
        !checklist.hours && t.home.missingHours,
      ].filter(Boolean)
    : [];

  // Cada paso recibe si es el siguiente, para resaltar solo su botón.
  const steps = checklist
    ? [
        {
          done: checklist.category,
          title: t.home.categoryTitle,
          text: t.home.categoryText,
          action: (next: boolean) => (
            <Link href="/dashboard/menu?nuevo=categoria" className={next ? limeButton : lineButton}>
              <Plus size={16} aria-hidden />
              {t.home.categoryCta}
            </Link>
          ),
        },
        {
          done: checklist.dish,
          title: t.home.dishTitle,
          text: t.home.dishText,
          // Sin categorías no se puede cargar un plato.
          action: checklist.category
            ? (next: boolean) => (
                <>
                  <Link href="/dashboard/menu?nuevo=plato" className={next ? limeButton : lineButton}>
                    <Plus size={16} aria-hidden />
                    {t.menu.addDish}
                  </Link>
                  <Link href="/dashboard/menu?nuevo=importar" className={lineButton}>
                    <Upload size={16} aria-hidden />
                    {t.menu.importFromExcel}
                  </Link>
                </>
              )
            : null,
        },
        {
          done: profileDone,
          title: t.home.profileTitle,
          text: missing.length > 0 && missing.length < 3 ? t.home.profileMissing(missing.join(", ")) : t.home.profileText,
          action: (next: boolean) => (
            <Link
              href={checklist.logo && checklist.cover ? "/dashboard/settings#horario" : "/dashboard/settings"}
              className={next ? limeButton : lineButton}
            >
              {t.home.profileCta}
            </Link>
          ),
        },
        {
          done: checklist.eats,
          title: t.home.eatsTitle,
          text: t.home.eatsText,
          action: (next: boolean) => (
            <Link href="/dashboard/settings#zertoo-eats" className={next ? limeButton : lineButton}>
              {t.home.eatsCta}
            </Link>
          ),
        },
        {
          done: checklist.shared,
          title: t.home.shareTitle,
          text: t.home.shareText,
          action: (next: boolean) => (
            <button type="button" onClick={() => setQrOpen(true)} className={next ? limeButton : lineButton}>
              {t.home.shareCta}
            </button>
          ),
        },
      ]
    : [];

  const doneCount = steps.filter((s) => s.done).length;
  const nextIndex = steps.findIndex((s) => !s.done);
  const incomplete = nextIndex !== -1;
  const settingUp = incomplete && !hidden;
  const hasViews = menuStats !== null && menuStats.totalViews > 0;

  async function changeHidden(value: boolean) {
    setHideError(false);
    setHidden(value);
    const res = await fetch("/api/tenant/setup-checklist", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hidden: value }),
    }).catch(() => null);
    if (!res?.ok) {
      setHidden(!value);
      setHideError(true);
      return;
    }
    router.refresh();
  }

  const textButton = "min-h-11 px-3 text-sm font-semibold text-[#343233]/70 underline underline-offset-4 hover:text-[#002D09]";

  // El QR se anota al cerrarlo: si se anotara al abrir, este paso podría
  // completarse y desaparecer la lista con el QR todavía en pantalla.
  async function closeQr() {
    setQrOpen(false);
    await markMenuShared();
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[26px] font-extrabold tracking-tight">{t.home.title}</h1>
        <p className="text-sm text-[#343233]/70 mt-1">{settingUp ? t.home.subtitleSetup : t.home.subtitleActive}</p>
      </div>

      {settingUp && (
        <div className="grid gap-5 items-start lg:grid-cols-[minmax(0,1fr)_280px]">
          <DashboardCard>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-bold">{t.home.stepsTitle}</h2>
              <span className="text-[13px] font-bold">{t.home.progress(doneCount, steps.length)}</span>
            </div>
            <div
              role="img"
              aria-label={t.home.progressLabel(doneCount, steps.length)}
              className="h-1.5 rounded-full bg-[#002D09]/10 mt-3 mb-2.5"
            >
              <div className="h-1.5 rounded-full bg-[#002D09]" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
            </div>

            <ol className="flex flex-col">
              {steps.map((step, i) => {
                const next = i === nextIndex;
                return (
                  <li
                    key={step.title}
                    className={`flex flex-wrap items-center gap-x-3.5 gap-y-2.5 p-3.5 ${
                      next ? "bg-[#F7F8F4] rounded-xl" : "border-b border-[#002D09]/[0.08] last:border-b-0"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[13px] font-bold ${
                        step.done ? "bg-[#002D09] text-white" : next ? "bg-[#E7FF00]" : "border-[1.5px] border-[#002D09]/25"
                      }`}
                    >
                      {step.done ? <Check size={15} /> : i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className={`text-[15px] font-bold ${step.done ? "line-through text-[#343233]/70" : ""}`}>
                        {step.title}
                        {step.done && <span className="sr-only"> ({t.home.done})</span>}
                      </p>
                      {!step.done && <p className="text-[13px] leading-normal text-[#343233]/70 mt-1">{step.text}</p>}
                    </div>
                    {!step.done && step.action && (
                      <div className={`flex flex-wrap gap-2 w-full pl-[42px] ${next ? "" : "sm:w-auto sm:pl-0"}`}>
                        {step.action(next)}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="flex justify-end mt-2">
              <button type="button" onClick={() => changeHidden(true)} className={textButton}>
                {t.home.hideSteps}
              </button>
            </div>
          </DashboardCard>

          <div className="flex flex-col gap-5 min-w-0">
            <DashboardCard className="!p-[18px] flex flex-col gap-2.5">
              <h2 className="text-[15px] font-bold">{t.home.publicMenu}</h2>
              <MenuLinkRow url={publicUrl} onShared={() => router.refresh()} />
            </DashboardCard>

            {checklist && !ordersModule && (
              <DashboardCard className="!p-[18px] flex flex-col gap-2">
                <h2 className="text-[15px] font-bold flex items-center gap-2">
                  {!checklist.eats && <Lock size={16} aria-hidden />}
                  {t.home.ordersTitle}
                </h2>
                <p className="text-[13px] leading-normal text-[#343233]/70">
                  {checklist.eats ? t.home.ordersReady : t.home.ordersLocked}
                </p>
                {checklist.eats && (
                  <Link href="/dashboard/modules" className={lineButton}>
                    {t.home.ordersCta}
                  </Link>
                )}
              </DashboardCard>
            )}
          </div>
        </div>
      )}

      {settingUp && menuStats && !hasViews && (
        <DashboardCard className="flex items-center gap-4">
          <span className="w-11 h-11 rounded-xl bg-[#F7F8F4] flex items-center justify-center shrink-0">
            <BarChart3 size={20} aria-hidden />
          </span>
          <div>
            <h2 className="text-[15px] font-bold">{t.home.statsTitle}</h2>
            <p className="text-[13px] leading-normal text-[#343233]/70 mt-1">{t.home.statsEmpty}</p>
          </div>
        </DashboardCard>
      )}

      {(!settingUp || hasViews) && (
        <DashboardCard className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[15px] font-bold">{t.home.menuCard}</h2>
            {/* Mientras se ven los pasos, el link ya está arriba. */}
            {!settingUp && (
              <div className="w-full sm:w-[380px] min-w-0">
                <MenuLinkRow url={publicUrl} onShared={() => router.refresh()} />
              </div>
            )}
          </div>
          {menuStats && hasViews && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              <TrendStatCard label={t.menu.activeDishes} value={menuStats.activeDishes} />
              <TrendStatCard label={t.menu.totalViews} value={menuStats.totalViews} />
              <TrendStatCard
                label={t.menu.views7d}
                value={menuStats.viewsLast7Days}
                changePercent={menuStats.viewsChangePercent}
              />
              <TrendStatCard
                label={t.menu.avgRating}
                value={menuStats.avgRating !== null ? menuStats.avgRating.toFixed(1) : "—"}
              />
            </div>
          )}
          {menuStats && !hasViews && <p className="text-[13px] text-[#343233]/70">{t.home.statsEmpty}</p>}
        </DashboardCard>
      )}

      {showOrderStats && (
        <DashboardCard>
          <OrderStatsPanel currency={currency} />
        </DashboardCard>
      )}

      {incomplete && hidden && (
        <div className="flex justify-center">
          <button type="button" onClick={() => changeHidden(false)} className={textButton}>
            {t.home.showSteps}
          </button>
        </div>
      )}

      {hideError && (
        <p role="alert" className="text-sm text-red-700 text-center">
          {t.home.hideError}
        </p>
      )}

      {qrOpen && <LinkQrModal url={publicUrl} onClose={closeQr} />}
    </div>
  );
}
