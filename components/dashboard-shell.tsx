"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X, UtensilsCrossed, Calendar, Link2, Star, Settings, Blocks, CreditCard, MessageCircleQuestion, Stamp, Gift, Users, ShoppingBag, Megaphone, Clapperboard, ConciergeBell, LogOut, Heart, ChevronDown, House, UserCog, PanelLeftClose, PanelLeftOpen, Receipt } from "lucide-react";
import { dashboardTranslations, type DashLang } from "@/lib/i18n-dashboard";
import { DashboardLangContext } from "@/lib/dashboard-lang-context";
import type { PermissionKey } from "@/lib/permissions";
import type { ModuleType } from "@/lib/modules";
import { ConfirmProvider } from "@/components/confirm-dialog";
import { IconButton, focusRing } from "@/components/button";

const LOGO = "/logo.svg";

export default function DashboardShell({
  tenant,
  enabledModules,
  billingStatus,
  role,
  permissions,
  initialCollapsed = false,
  children,
}: {
  tenant: { name: string; logoUrl: string | null };
  enabledModules: ModuleType[];
  billingStatus?: "trialing" | "trial_expired" | "active" | "past_due" | "canceled";
  role: "OWNER" | "STAFF";
  // Solo importa para STAFF — un OWNER ve todo prendido sin mirar esto.
  permissions: PermissionKey[];
  // Cómo dejó la persona el menú lateral la última vez.
  initialCollapsed?: boolean;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  // Solo en escritorio: el menú lateral se puede dejar en iconos. Se guarda en
  // una cookie para que el servidor ya lo pinte así y no "salte" al cargar.
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `zertoo_sidebar=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  }
  const pathname = usePathname();
  const router = useRouter();

  // Vive acá, no en /dashboard/settings — un STAFF al que le apagaron
  // el permiso de Ajustes se queda sin forma de cerrar sesión si el
  // botón depende de esa página. El nav siempre está disponible sin
  // importar qué permisos tenga.
  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  // Igual que en el resto del sitio: el idioma se guarda en localStorage
  // bajo la misma clave que la landing/login/signup, así que si alguien
  // ya lo cambió en otra parte del sitio, el dashboard respeta esa
  // elección desde el primer momento.
  const [lang, setLangState] = useState<DashLang>("es");
  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem("zertoo_lang");
    setLangState(stored === "en" ? "en" : "es");
  }, []);
  function setLang(l: DashLang) {
    setLangState(l);
    if (typeof window !== "undefined") window.localStorage.setItem("zertoo_lang", l);
  }
  const t = dashboardTranslations[lang];

  const MODULE_NAV: Record<"RESTAURANT" | "SMALL_BUSINESS", { href: string; label: string; icon: any; permissionKey: PermissionKey }> = {
    RESTAURANT: { href: "/dashboard/menu", label: t.nav.menu, icon: UtensilsCrossed, permissionKey: "MENU" },
    SMALL_BUSINESS: { href: "/dashboard/bookings", label: t.nav.bookings, icon: Calendar, permissionKey: "BOOKINGS" },
  };
  const MODULE_ORDER: ("RESTAURANT" | "SMALL_BUSINESS")[] = ["RESTAURANT", "SMALL_BUSINESS"];

  type LeafItem = { kind: "leaf"; href: string; label: string; icon: any; permissionKey: PermissionKey | null };
  type GroupItem = { kind: "group"; label: string; icon: any; children: LeafItem[] };
  const leaf = (item: Omit<LeafItem, "kind">): LeafItem => ({ kind: "leaf", ...item });

  // El nav muestra un link por cada módulo pago activo del negocio
  // (puede ser más de uno), en un orden fijo, más las secciones
  // comunes. Cada item lleva su permissionKey — si el negocio tiene
  // ese módulo activo pero el STAFF no tiene el permiso puntual, el
  // item de todas formas aparece (para que sepa que existe) pero
  // deshabilitado.
  //
  // Smartlink ya NO es un módulo pago — es gratis e incluido para
  // cualquier tenant, por eso vive acá abajo junto con Reseñas/FAQs
  // en vez de en MODULE_NAV, sin que enabledModules lo condicione
  // para nada.
  //
  // Reward/Promotions/Stamps van agrupados bajo "Loyalty" — un grupo
  // colapsable, no un módulo ni un permiso en sí mismo (cada hijo
  // sigue chequeando su propio permissionKey igual que antes).
  const operationItems: LeafItem[] = [
    ...MODULE_ORDER.filter((m) => enabledModules.includes(m)).map((m) => leaf(MODULE_NAV[m])),
    ...(enabledModules.includes("RESTAURANT")
      ? [leaf({ href: "/dashboard/orders", label: t.nav.orders, icon: ShoppingBag, permissionKey: "ORDERS" })]
      : []),
    // Ingresos del negocio: solo los ve el dueño.
    ...(role === "OWNER" && enabledModules.includes("ORDERS")
      ? [leaf({ href: "/dashboard/sales", label: t.nav.sales, icon: Receipt, permissionKey: null })]
      : []),
    leaf({ href: "/dashboard/smartlink", label: t.nav.smartlink, icon: Link2, permissionKey: "SMARTLINK" }),
  ];

  const customerItems: (LeafItem | GroupItem)[] = [
    leaf({ href: "/dashboard/customers", label: t.nav.customers, icon: Users, permissionKey: "CUSTOMERS" }),
    leaf({ href: "/dashboard/reviews", label: t.nav.reviews, icon: Star, permissionKey: "REVIEWS" }),
    ...(enabledModules.includes("RESTAURANT")
      ? [leaf({ href: "/dashboard/waiter-reviews", label: t.nav.waiterReviews, icon: ConciergeBell, permissionKey: "REVIEWS" })]
      : []),
    {
      kind: "group",
      label: t.nav.loyaltyGroup,
      icon: Heart,
      children: [
        ...(enabledModules.includes("RESTAURANT")
          ? [leaf({ href: "/dashboard/menu-leads", label: t.nav.menuLeads, icon: Gift, permissionKey: "MENU_LEADS" })]
          : []),
        leaf({ href: "/dashboard/promotions", label: t.nav.promotions, icon: Megaphone, permissionKey: "PROMOTIONS" }),
        leaf({ href: "/dashboard/reels", label: t.nav.reels, icon: Clapperboard, permissionKey: "PROMOTIONS" }),
        leaf({ href: "/dashboard/loyalty", label: t.nav.loyalty, icon: Stamp, permissionKey: "LOYALTY" }),
      ],
    },
    leaf({ href: "/dashboard/faqs", label: t.nav.faqs, icon: MessageCircleQuestion, permissionKey: "FAQS" }),
  ];

  const settingsItems: LeafItem[] = [
    leaf({ href: "/dashboard/modules", label: t.nav.modules, icon: Blocks, permissionKey: "MODULES" }),
    leaf({ href: "/dashboard/billing", label: t.nav.billing, icon: CreditCard, permissionKey: "BILLING" }),
    leaf({ href: "/dashboard/settings", label: t.nav.settings, icon: Settings, permissionKey: "SETTINGS" }),
    // Solo el dueño ve y administra el equipo — nunca es un permiso que
    // se pueda tildar, ni siquiera aparece deshabilitado para STAFF (ver
    // requireOwner() en lib/auth.ts: administrar staff queda afuera del
    // sistema de permisos a propósito, para que nadie se autoescale).
    ...(role === "OWNER" ? [leaf({ href: "/dashboard/team", label: t.nav.team, icon: UserCog, permissionKey: null })] : []),
  ];

  // Inicio va suelto arriba; el resto, en tres bloques con título.
  const navSections: { label: string | null; items: (LeafItem | GroupItem)[] }[] = [
    {
      label: null,
      // Inicio no pide permiso: cada bloque de adentro revisa el suyo.
      items: enabledModules.includes("RESTAURANT")
        ? [leaf({ href: "/dashboard/home", label: t.nav.home, icon: House, permissionKey: null })]
        : [],
    },
    { label: t.nav.groupOperation, items: operationItems },
    { label: t.nav.groupCustomers, items: customerItems },
    { label: t.nav.groupSettings, items: settingsItems },
  ];

  const loyaltyGroupHrefs = customerItems.find((i): i is GroupItem => i.kind === "group")?.children.map((c) => c.href) ?? [];
  const [loyaltyOpen, setLoyaltyOpen] = useState(() => loyaltyGroupHrefs.includes(pathname));
  useEffect(() => {
    if (loyaltyGroupHrefs.includes(pathname)) setLoyaltyOpen(true);
    // Solo se auto-expande al entrar a una de sus páginas — si la
    // persona la cierra a mano después, no se le vuelve a abrir sola
    // mientras siga en esa misma página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const TenantBadge = ({ size = "w-8 h-8" }: { size?: string }) =>
    tenant.logoUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={tenant.logoUrl} alt="" className={`${size} rounded-lg object-cover shrink-0`} />
    ) : (
      <div className={`${size} rounded-lg bg-surface flex items-center justify-center shrink-0 text-xs font-bold`}>
        {tenant.name.charAt(0).toUpperCase()}
      </div>
    );

  // Son funciones y no componentes a propósito: así los botones no se vuelven a
  // crear en cada cambio y quien navega con teclado no pierde el foco.
  const renderLangSwitch = (vertical = false) => (
    <div
      className={`flex items-center border border-brand/15 p-0.5 text-xs font-bold shrink-0 ${
        vertical ? "flex-col self-center rounded-2xl" : "rounded-full"
      }`}
    >
      {(["ES", "EN"] as const).map((l) => {
        const value = l.toLowerCase() as DashLang;
        const active = lang === value;
        return (
          <button
            key={l}
            type="button"
            onClick={() => setLang(value)}
            aria-pressed={active}
            className={`px-2 py-1 rounded-full transition-colors ${focusRing} ${active ? "bg-brand text-white" : "text-ink/70"}`}
          >
            {l}
          </button>
        );
      })}
    </div>
  );

  type NavOptions = { compact?: boolean; onNavigate?: () => void };

  const renderLeaf = (
    { href, label, icon: Icon, permissionKey }: LeafItem,
    { compact, onNavigate, indented }: NavOptions & { indented?: boolean }
  ) => {
    const active = pathname === href;
    // El dueño siempre tiene todo prendido — el toggle solo aplica a
    // STAFF. El link sigue visible aunque esté apagado (así sabe que
    // la sección existe), pero en gris y sin poder entrar; el bloqueo
    // real pasa en el servidor (requirePagePermission), no acá.
    const enabled = role === "OWNER" || !permissionKey || permissions.includes(permissionKey);
    // En celular cada fila mide 44px para tocarla cómodo; en escritorio
    // van más juntas para que entren los tres bloques.
    const padding = compact ? "justify-center py-2" : indented ? "pl-9 pr-3 py-3 md:py-2" : "px-3 py-3 md:py-2";
    const base = `relative flex items-center gap-2.5 ${padding} rounded-xl text-sm font-medium`;
    // En iconos, el nombre sigue ahí para lectores de pantalla y aparece al pasar el cursor.
    const content = (
      <>
        <Icon size={compact ? 18 : 16} aria-hidden className="shrink-0" />
        <span className={compact ? "sr-only" : "truncate"}>{label}</span>
      </>
    );

    if (!enabled) {
      return (
        <span
          key={href}
          aria-disabled="true"
          title={compact ? `${label}: ${t.nav.disabledHint}` : t.nav.disabledHint}
          className={`${base} text-ink/50 cursor-not-allowed select-none`}
        >
          {content}
        </span>
      );
    }

    return (
      <Link
        key={href}
        href={href}
        onClick={onNavigate}
        title={compact ? label : undefined}
        aria-current={active ? "page" : undefined}
        className={`${base} transition-colors ${focusRing} ${
          active
            ? "bg-brand text-white"
            : `text-ink hover:text-brand ${compact && indented ? "hover:bg-white" : "hover:bg-surface"}`
        }`}
      >
        {content}
      </Link>
    );
  };

  const renderNavItem = (item: LeafItem | GroupItem, options: NavOptions) => {
    if (item.kind === "leaf") return renderLeaf(item, options);

    const { compact } = options;
    const groupActive = item.children.some((c) => c.href === pathname);
    return (
      <div key={item.label}>
        <button
          type="button"
          onClick={() => setLoyaltyOpen((v) => !v)}
          aria-expanded={loyaltyOpen}
          title={compact ? item.label : undefined}
          className={`relative flex w-full items-center gap-2.5 rounded-xl text-sm font-medium transition-colors ${focusRing} ${
            compact ? "justify-center py-2" : "px-3 py-3 md:py-2"
          } ${groupActive ? "text-brand" : "text-ink hover:bg-surface hover:text-brand"}`}
        >
          <item.icon size={compact ? 18 : 16} aria-hidden className="shrink-0" />
          <span className={compact ? "sr-only" : "flex-1 text-left"}>{item.label}</span>
          <ChevronDown
            size={compact ? 10 : 14}
            aria-hidden
            className={`transition-transform ${compact ? "absolute right-0.5" : ""} ${loyaltyOpen ? "rotate-180" : ""}`}
          />
        </button>
        {loyaltyOpen && (
          <div className={`flex flex-col gap-0.5 mt-0.5 ${compact ? "bg-surface rounded-xl" : ""}`}>
            {item.children.map((child) => renderLeaf(child, { ...options, indented: true }))}
          </div>
        )}
      </div>
    );
  };

  // Cada bloque va separado del anterior por una línea.
  const renderNav = (options: NavOptions) => (
    <nav className="flex flex-col">
      {navSections
        .filter((section) => section.items.length > 0)
        .map((section, index) => (
          <div
            key={section.label ?? "home"}
            role={section.label ? "group" : undefined}
            aria-label={section.label ?? undefined}
            className={`flex flex-col gap-0.5 ${index > 0 ? "mt-2.5 pt-2.5 border-t border-black/10" : ""}`}
          >
            {section.label && !options.compact && (
              <p aria-hidden className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink/70">
                {section.label}
              </p>
            )}
            {section.items.map((item) => renderNavItem(item, options))}
          </div>
        ))}
    </nav>
  );

  const renderLogout = (compact = false) => (
    <button
      type="button"
      onClick={handleLogout}
      title={compact ? t.nav.logout : undefined}
      className={`relative flex items-center gap-2.5 py-2.5 rounded-xl text-sm font-medium text-ink/70 hover:bg-surface hover:text-danger-600 ${focusRing} ${
        compact ? "justify-center" : "px-3"
      }`}
    >
      <LogOut size={compact ? 18 : 16} aria-hidden />
      <span className={compact ? "sr-only" : ""}>{t.nav.logout}</span>
    </button>
  );

  return (
    <DashboardLangContext.Provider value={{ lang, setLang, t }}>
      <ConfirmProvider>
      <div className="min-h-screen bg-canvas text-brand flex flex-col">
        {/* Top bar solo en mobile */}
        <div className="md:hidden flex items-center justify-between border-b border-brand/[0.08] px-4 h-16 sticky top-0 bg-white z-40">
          <div className="flex items-center gap-2.5 min-w-0">
            <TenantBadge size="w-7 h-7" />
            <span className="text-sm font-semibold truncate">{tenant.name}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {renderLangSwitch()}
            <button
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? t.nav.closeMenu : t.nav.openMenu}
              className="p-1.5"
            >
              {mobileOpen ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
            </button>
          </div>
        </div>

        {/* Menú desplegable en mobile */}
        {mobileOpen && (
          <div className="md:hidden border-b border-brand/[0.08] px-4 py-3 sticky top-16 bg-white z-30 max-h-[calc(100dvh-4rem)] overflow-y-auto">
            {renderNav({ onNavigate: () => setMobileOpen(false) })}
            <div className="flex flex-col mt-3 pt-2 border-t border-black/10">{renderLogout()}</div>
          </div>
        )}

        <div
          className={`grid flex-1 md:transition-[grid-template-columns] md:duration-200 motion-reduce:transition-none ${
            collapsed ? "md:grid-cols-[76px_1fr]" : "md:grid-cols-[248px_1fr]"
          }`}
        >
          {/* Sidebar fija, solo en desktop */}
          <aside
            className={`hidden md:flex min-w-0 overflow-hidden bg-white border-r border-black/[0.06] py-4 flex-col gap-3 sticky top-0 h-screen ${
              collapsed ? "px-3" : "px-5"
            }`}
          >
            <div className={`flex items-center gap-2 ${collapsed ? "justify-center" : "justify-between"}`}>
              {!collapsed && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={LOGO} alt="Zertoo" className="h-7 w-auto" />
              )}
              {!collapsed && <div className="ml-auto">{renderLangSwitch()}</div>}
              <IconButton
                label={collapsed ? t.nav.expandMenu : t.nav.collapseMenu}
                aria-expanded={!collapsed}
                onClick={toggleCollapsed}
                className={collapsed ? "-my-2" : "-my-2 -mr-2"}
              >
                {collapsed ? <PanelLeftOpen size={18} aria-hidden /> : <PanelLeftClose size={18} aria-hidden />}
              </IconButton>
            </div>

            <div className={`flex items-center gap-2.5 ${collapsed ? "justify-center" : "px-1"}`} title={collapsed ? tenant.name : undefined}>
              <TenantBadge />
              <span className={collapsed ? "sr-only" : "text-sm font-semibold truncate"}>{tenant.name}</span>
            </div>

            {/* En pantallas bajas se desplaza solo el menú; cerrar sesión queda a la vista. */}
            <div
              className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden [scrollbar-width:thin] ${
                collapsed ? "-mx-1 px-1" : "-ml-1 pl-1 -mr-3 pr-1"
              }`}
            >
              {renderNav({ compact: collapsed })}
            </div>

            <div className="flex flex-col gap-3 pt-3 border-t border-black/10">
              {collapsed && renderLangSwitch(true)}
              {renderLogout(collapsed)}
            </div>
          </aside>

          <main className="p-4 sm:p-6 md:p-9 min-w-0">
            <div className="w-full max-w-5xl mx-auto flex flex-col gap-5">
              {(billingStatus === "trial_expired" || billingStatus === "past_due") && (
                <a
                  href="/dashboard/billing"
                  className="block rounded-xl px-4 py-3 text-sm font-medium bg-warning-50 text-warning-800 border border-warning-200 hover:bg-warning-100"
                >
                  {billingStatus === "trial_expired" ? t.billingBanner.trialExpired : t.billingBanner.pastDue}{" "}
                  <span className="underline">{t.billingBanner.goToBilling}</span>
                </a>
              )}
              {children}
            </div>
          </main>
        </div>

        <footer className="bg-white border-t border-black/[0.06] px-5 md:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO} alt="Zertoo" className="h-5 w-auto opacity-70" />
          <p className="text-xs text-ink/70">
            © {new Date().getFullYear()} Zertoo. {t.footer.rights}
          </p>
        </footer>
      </div>
      </ConfirmProvider>
    </DashboardLangContext.Provider>
  );
}
