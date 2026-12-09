"use client";

import { useEffect, useRef, useState } from "react";
import {
  Star,
  Mail,
  Phone,
  MapPin,
  ChevronLeft,
  ChevronRight,
  X,
  Heart,
  ShoppingCart,
  UtensilsCrossed,
  Salad,
  Baby,
  IceCreamCone,
  Wine,
  Coffee,
  Pizza,
  Soup,
  Sandwich,
  Fish,
  Beef,
  Cake,
} from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { setStoredLang, type Lang } from "@/lib/i18n-auth";
import FaqChatWidget from "@/components/faq-chat-widget";
import SmartImage from "@/components/smart-image";
import DialogA11y from "@/components/use-dialog-a11y";
import WaiterReviewModal from "./waiter-review-modal";
import { mutedColor } from "@/lib/contrast";
import PhoneField from "@/components/phone-field";

interface MenuItemAddOnData {
  id: string;
  name: string;
  price: number;
}
interface CartLine {
  lineId: string;
  menuItemId: string;
  quantity: number;
  addOnIds: string[];
  notes: string;
}
interface MenuItemData {
  id: string;
  categoryId: string;
  name: string;
  nameEn: string | null;
  description: string | null;
  descriptionEn: string | null;
  price: number;
  variablePrice: boolean;
  status: "AVAILABLE" | "SOLD_OUT" | "SEASONAL";
  featured: boolean;
  imageUrl: string | null;
  addOns: MenuItemAddOnData[];
}
interface CategoryData {
  id: string;
  name: string;
  nameEn: string | null;
}
interface TenantData {
  name: string;
  slug: string;
  logoUrl: string | null;
  heroImageUrl: string | null;
  heroTagline: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
  currency: string;
  secondaryCurrencyCode: string | null;
  secondaryCurrencyRate: number | null;
  themeBgColor: string;
  themeTextColor: string;
  buttonColor: string;
  buttonTextColor: string;
  menuCardColor: string;
  menuPageTextColor: string;
  menuShowPhotos: boolean;
  menuLeadEnabled: boolean;
  menuLeadButtonLabel: string;
  orderingEnabled: boolean;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFee: number | null;
  minDeliveryAmount: number | null;
}

// Negocios de un solo local no tienen ninguna — el checkout sigue
// usando pickup/delivery/deliveryFee/minDeliveryAmount de TenantData
// tal cual. En cuanto hay al menos una, el checkout pide elegir local
// y usa la configuración de ESA location en su lugar.
interface LocationData {
  id: string;
  name: string;
  address: string | null;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFee: number | null;
  minDeliveryAmount: number | null;
}

// Función de módulo (no un método interno de PublicMenu) porque
// CheckoutModal e ItemCustomizeModal, definidos más abajo en este
// mismo archivo, también necesitan resolver el nombre del plato
// según el idioma — y al ser componentes hermanos, no pueden ver
// funciones declaradas dentro de PublicMenu.
// Los negocios no cargan un ícono por categoría, así que se elige uno por
// el nombre (ES/EN); si no calza con nada, el cubierto de siempre.
function categoryIcon(name: string) {
  const n = name.toLowerCase();
  if (/(entrada|appetizer|starter|ensalada|salad|tapas|aperitivo)/.test(n)) return Salad;
  if (/(kid|niñ|nino|infantil|children)/.test(n)) return Baby;
  if (/(postre|dessert|helado|ice cream|sweet|dulce)/.test(n)) return IceCreamCone;
  if (/(torta|cake|pastel|panader|bakery)/.test(n)) return Cake;
  if (/(bebida|drink|cocktail|coctel|cóctel|vino|wine|cerveza|beer|licor|liquor|jugo|juice|bar\b)/.test(n)) return Wine;
  if (/(café|cafe|coffee|desayuno|breakfast|brunch)/.test(n)) return Coffee;
  if (/pizza/.test(n)) return Pizza;
  if (/(sopa|soup|caldo)/.test(n)) return Soup;
  if (/(burger|hamburg|sandwich|sándwich|wrap)/.test(n)) return Sandwich;
  if (/(seafood|marisco|pescado|fish|sushi|ceviche)/.test(n)) return Fish;
  if (/(carne|beef|steak|parrilla|grill|bbq)/.test(n)) return Beef;
  return UtensilsCrossed;
}

function resolveItemName(item: MenuItemData, lang: string) {
  return lang === "en" && item.nameEn ? item.nameEn : item.name;
}

export default function PublicMenu({
  tenant: tenantProp,
  categories,
  items,
  avgRating,
  reviewCount,
  waiterReviewsAvailable,
  locations,
}: {
  tenant: TenantData;
  categories: CategoryData[];
  items: MenuItemData[];
  avgRating: number | null;
  reviewCount: number;
  waiterReviewsAvailable: boolean;
  locations: LocationData[];
}) {
  // Los colores los elige cada negocio en Ajustes y se respetan tal cual.
  const tenant = tenantProp;
  // Gris para descripciones y segunda moneda, calculado contra el fondo de la tarjeta.
  const mutedText = mutedColor(tenant.themeTextColor, tenant.menuCardColor);

  // El nombre de cada plato NUNCA se traduce (puede ser cualquier cosa —
  // una marca, un plato regional, etc.). Solo las categorías y las
  // descripciones tienen una versión en inglés opcional, escrita a mano
  // por el negocio en su dashboard — no hay traducción automática.
  //
  // El inglés es el idioma principal del menú: arranca en "en" salvo que
  // la persona ya haya elegido español explícitamente. Donde falte la
  // versión en inglés de un nombre o descripción se muestra la original.
  const [lang, setLang] = useState<Lang>("en");
  const [showWaiterReview, setShowWaiterReview] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem("zertoo_lang");
    setLang(stored === "es" ? "es" : "en");
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  function favLabel(isFav: boolean): string {
    if (isFav) return lang === "en" ? "Remove from favorites" : "Quitar de favoritos";
    return lang === "en" ? "Add to favorites" : "Agregar a favoritos";
  }

  function categoryLabel(cat: CategoryData) {
    return lang === "en" && cat.nameEn ? cat.nameEn : cat.name;
  }
  function itemDescription(item: MenuItemData) {
    return lang === "en" ? item.descriptionEn || item.description : item.description || item.descriptionEn;
  }

  function priceLabel(item: MenuItemData) {
    if (item.variablePrice) return lang === "en" ? "Ask" : "Preguntar";
    const primary = formatCurrency(item.price, tenant.currency);
    if (!tenant.secondaryCurrencyCode || !tenant.secondaryCurrencyRate) return primary;
    const secondary = formatCurrency(item.price * tenant.secondaryCurrencyRate, tenant.secondaryCurrencyCode);
    return (
      <>
        <span className="font-bold">{primary}</span>{" "}
        <span className="font-normal opacity-70">/ {secondary}</span>
      </>
    );
  }

  // Wishlist del cliente: solo vive en su navegador (no requiere cuenta
  // ni login), separada por negocio, para que marcar favoritos en un
  // restaurante no se mezcle con los de otro.
  const wishlistKey = `zertoo_wishlist_${tenant.slug}`;
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [showWishlistOnly, setShowWishlistOnly] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const stored = window.localStorage.getItem(wishlistKey);
      if (stored) setWishlist(JSON.parse(stored));
    } catch {
      // localStorage corrupto o bloqueado — no es crítico, sigue en 0
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleWishlist(itemId: string) {
    setWishlist((prev) => {
      const next = prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId];
      try {
        window.localStorage.setItem(wishlistKey, JSON.stringify(next));
      } catch {
        // no crítico
      }
      return next;
    });
  }

  const visibleItems = showWishlistOnly ? items.filter((i) => wishlist.includes(i.id)) : items;
  const categoriesWithItems = categories.filter((cat) => visibleItems.some((i) => i.categoryId === cat.id));
  const featuredItems = visibleItems.filter((i) => i.featured && i.status !== "SOLD_OUT").slice(0, 2);
  const [activeCategory, setActiveCategory] = useState<string | null>(categoriesWithItems[0]?.id ?? null);
  const [zoomedItem, setZoomedItem] = useState<MenuItemData | null>(null);
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  // Cada línea del carrito es su propia configuración — así el mismo
  // plato puede estar dos veces en el carrito con add-ons distintos
  // (ej. una hamburguesa con papas, otra sin nada).
  const [cartLines, setCartLines] = useState<CartLine[]>([]);
  const [customizeItem, setCustomizeItem] = useState<MenuItemData | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const allItems = items;

  function lineTotal(line: CartLine): number {
    const item = allItems.find((i) => i.id === line.menuItemId);
    if (!item) return 0;
    const addOnsTotal = line.addOnIds.reduce((sum, id) => {
      const addOn = item.addOns.find((a) => a.id === id);
      return sum + (addOn?.price ?? 0);
    }, 0);
    return (item.price + addOnsTotal) * line.quantity;
  }

  const cartCount = cartLines.reduce((sum, l) => sum + l.quantity, 0);
  const cartSubtotal = cartLines.reduce((sum, l) => sum + lineTotal(l), 0);

  // Para platos SIN add-ons, "+"/"-" es un ajuste rápido de cantidad,
  // sin abrir ningún modal — mismo comportamiento simple que ya había.
  function quickAdd(itemId: string) {
    setCartLines((prev) => {
      const existing = prev.find((l) => l.menuItemId === itemId && l.addOnIds.length === 0 && !l.notes);
      if (existing) {
        return prev.map((l) => (l.lineId === existing.lineId ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...prev, { lineId: crypto.randomUUID(), menuItemId: itemId, quantity: 1, addOnIds: [], notes: "" }];
    });
  }
  function quickRemove(itemId: string) {
    setCartLines((prev) => {
      const existing = prev.find((l) => l.menuItemId === itemId && l.addOnIds.length === 0 && !l.notes);
      if (!existing) return prev;
      if (existing.quantity <= 1) return prev.filter((l) => l.lineId !== existing.lineId);
      return prev.map((l) => (l.lineId === existing.lineId ? { ...l, quantity: l.quantity - 1 } : l));
    });
  }
  function quickQuantityFor(itemId: string): number {
    return cartLines.find((l) => l.menuItemId === itemId && l.addOnIds.length === 0 && !l.notes)?.quantity ?? 0;
  }
  function addCustomizedLine(line: Omit<CartLine, "lineId">) {
    setCartLines((prev) => [...prev, { ...line, lineId: crypto.randomUUID() }]);
  }
  function removeLine(lineId: string) {
    setCartLines((prev) => prev.filter((l) => l.lineId !== lineId));
  }

  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const navRef = useRef<HTMLElement | null>(null);
  const categoryScrollRef = useRef<HTMLDivElement | null>(null);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(false);

  // Con el scrollbar escondido (por estética), en computadora no había
  // ninguna pista de que hubiera más categorías para el lado — estas
  // flechas son la forma confiable de llegar a ellas sin depender de
  // que alguien sepa "arrastrar" con el mouse.
  function updateCategoryArrows() {
    const el = categoryScrollRef.current;
    if (!el) return;
    setShowLeftArrow(el.scrollLeft > 4);
    setShowRightArrow(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  }

  useEffect(() => {
    updateCategoryArrows();
    const el = categoryScrollRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateCategoryArrows);
    window.addEventListener("resize", updateCategoryArrows);
    return () => {
      el.removeEventListener("scroll", updateCategoryArrows);
      window.removeEventListener("resize", updateCategoryArrows);
    };
  }, [categoriesWithItems.length]);

  function scrollCategoryNav(direction: "left" | "right") {
    categoryScrollRef.current?.scrollBy({ left: direction === "left" ? -160 : 160, behavior: "smooth" });
  }

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute("data-category-id");
            if (id) setActiveCategory(id);
          }
        });
      },
      { rootMargin: "-120px 0px -70% 0px", threshold: 0 }
    );

    Object.values(sectionRefs.current).forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [categoriesWithItems.length]);

  function scrollToCategory(id: string) {
    const el = sectionRefs.current[id];
    if (!el) return;
    const navHeight = navRef.current?.offsetHeight ?? 0;
    const top = el.getBoundingClientRect().top + window.scrollY - navHeight - 12;
    window.scrollTo({ top, behavior: "smooth" });
  }

  function priceParts(item: MenuItemData): { primary: string; secondary: string | null } {
    const primary = formatCurrency(item.price, tenant.currency);
    if (!tenant.secondaryCurrencyCode || !tenant.secondaryCurrencyRate) return { primary, secondary: null };
    return { primary, secondary: formatCurrency(item.price * tenant.secondaryCurrencyRate, tenant.secondaryCurrencyCode) };
  }

  // Tarjeta de plato: foto grande a la izquierda con el corazón encima,
  // nombre, descripción, precio (con la moneda secundaria al lado) y el
  // botón redondo de agregar abajo a la derecha.
  function renderItem(item: MenuItemData, featured = false) {
    const hasPhoto = tenant.menuShowPhotos && Boolean(item.imageUrl);
    const liked = wishlist.includes(item.id);
    const soldOut = item.status === "SOLD_OUT";
    const canOrder = tenant.orderingEnabled && !soldOut && !item.variablePrice;
    const qty = quickQuantityFor(item.id);
    const { primary, secondary } = priceParts(item);
    const hasAddOns = item.addOns.length > 0;
    const addStyle = { backgroundColor: tenant.buttonColor, color: tenant.buttonTextColor };

    return (
      <div
        key={`${featured ? "f-" : ""}${item.id}`}
        className={`relative flex gap-3 rounded-2xl border p-2 pr-3 shadow-[0_2px_14px_-8px_rgba(0,0,0,0.18)] ${soldOut ? "opacity-50" : ""}`}
        style={{ backgroundColor: tenant.menuCardColor, borderColor: "color-mix(in srgb, currentColor 6%, transparent)" }}
      >
        {hasPhoto && (
          <div
            className="relative aspect-square w-[30%] max-w-[120px] shrink-0 cursor-pointer self-start overflow-hidden rounded-xl bg-black/10 active:opacity-80"
            onClick={() => setZoomedItem(item)}
            role="button"
            tabIndex={0}
            aria-label={lang === "en" ? `Enlarge photo of ${resolveItemName(item, lang)}` : `Ampliar foto de ${resolveItemName(item, lang)}`}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setZoomedItem(item);
              }
            }}
          >
            <SmartImage
              src={item.imageUrl}
              alt={resolveItemName(item, lang)}
              fill
              className="object-cover"
              sizes="(min-width: 576px) 150px, 36vw"
            />
            {featured && (
              <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-orange-500 px-2 py-1 text-xs font-bold text-white">
                <Star size={10} className="fill-white" aria-hidden />
                {lang === "en" ? "Featured" : "Destacado"}
              </span>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleWishlist(item.id);
              }}
              aria-label={favLabel(liked)}
              className="absolute right-1.5 top-1.5 rounded-full bg-black/35 p-1.5 backdrop-blur-sm before:absolute before:-inset-1.5 before:content-['']"
            >
              <Heart size={15} className={liked ? "fill-red-500 text-red-500" : "text-white"} aria-hidden />
            </button>
          </div>
        )}

        <div className={`flex min-w-0 flex-1 flex-col pb-1 pt-1.5 ${hasPhoto ? "" : "pl-3"}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-[17px] font-bold leading-tight">{resolveItemName(item, lang)}</p>
            {!hasPhoto && (
              <button onClick={() => toggleWishlist(item.id)} aria-label={favLabel(liked)} className="relative shrink-0 p-1 before:absolute before:-inset-2 before:content-['']">
                <Heart
                  size={20}
                  className={liked ? "fill-red-500 text-red-500" : ""}
                  style={liked ? undefined : { opacity: 0.35 }}
                  aria-hidden
                />
              </button>
            )}
          </div>
          {itemDescription(item) && (
            <p className="mt-1 line-clamp-3 text-[12px] leading-[1.15]" style={{ color: mutedText }}>
              {itemDescription(item)}
            </p>
          )}

          <div className="mt-auto flex items-end justify-between gap-2 pt-1.5">
            {soldOut ? (
              <span className="inline-block rounded-md bg-red-50 px-2 py-0.5 text-xs text-red-700">{lang === "en" ? "Sold out" : "Agotado"}</span>
            ) : item.variablePrice ? (
              <span className="text-[15px] font-bold">{lang === "en" ? "Ask" : "Preguntar"}</span>
            ) : (
              <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                <span className="text-[15px] font-bold leading-tight">{primary}</span>
                {secondary && (
                  <>
                    <span className="h-3.5 w-px bg-current opacity-25" aria-hidden />
                    <span className="text-[12.5px] leading-tight" style={{ color: mutedText }}>{secondary}</span>
                  </>
                )}
              </div>
            )}

            {canOrder && (
              <div className="flex shrink-0 items-center gap-2">
                {!hasAddOns && qty > 0 && (
                  <>
                    <button
                      onClick={() => quickRemove(item.id)}
                      aria-label={lang === "en" ? "Remove one" : "Quitar uno"}
                      className="relative flex h-7 w-7 items-center justify-center rounded-full border text-base before:absolute before:-inset-2.5 before:content-['']"
                      style={{ borderColor: "color-mix(in srgb, currentColor 25%, transparent)" }}
                    >
                      −
                    </button>
                    <span className="w-4 text-center text-sm font-bold">{qty}</span>
                  </>
                )}
                <button
                  onClick={() => (hasAddOns ? setCustomizeItem(item) : quickAdd(item.id))}
                  aria-label={
                    hasAddOns
                      ? lang === "en"
                        ? "Customize and add to order"
                        : "Personalizar y agregar al pedido"
                      : lang === "en"
                        ? "Add to order"
                        : "Agregar al pedido"
                  }
                  className="relative flex h-8 w-8 items-center justify-center rounded-full text-xl font-light leading-none shadow-[0_4px_10px_-4px_rgba(0,0,0,0.45)] before:absolute before:-inset-2 before:content-[''] active:scale-95"
                  style={addStyle}
                >
                  +
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const hasContact = tenant.contactEmail || tenant.contactPhone || tenant.address;

  return (
    <div
      className="min-h-screen"
      style={{ backgroundColor: tenant.themeBgColor, color: tenant.themeTextColor }}
    >
      {/* Portada del local con los controles flotantes arriba (llamar, favoritos, idioma) */}
      <header className="relative h-[250px] overflow-hidden">
        {tenant.heroImageUrl ? (
          <SmartImage src={tenant.heroImageUrl} alt="" fill priority className="object-cover" sizes="100vw" />
        ) : (
          <div className="absolute inset-0" style={{ backgroundColor: tenant.themeTextColor, opacity: 0.9 }} />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/5 to-black/25" />
        <div className="relative z-10 mx-auto flex max-w-xl items-center justify-end gap-2 px-4 pt-[max(16px,env(safe-area-inset-top))]">
          <div className="flex items-center rounded-full border border-white/50 bg-black/25 p-0.5 text-xs font-bold backdrop-blur-md">
            {(["ES", "EN"] as const).map((l) => {
              const value = l.toLowerCase() as Lang;
              const active = lang === value;
              return (
                <button
                  key={l}
                  type="button"
                  onClick={() => {
                    setLang(value);
                    setStoredLang(value);
                  }}
                  aria-pressed={active}
                  className="relative rounded-full px-2.5 py-1.5 transition-colors before:absolute before:-inset-x-0.5 before:-inset-y-2 before:content-['']"
                  style={{
                    backgroundColor: active ? tenant.buttonColor : "transparent",
                    color: active ? tenant.buttonTextColor : "#fff",
                  }}
                >
                  {l}
                </button>
              );
            })}
          </div>
          <button
            onClick={() => setShowWishlistOnly((v) => !v)}
            aria-label={lang === "en" ? "See favorites" : "Ver favoritos"}
            className="relative flex h-11 min-w-[44px] items-center justify-center gap-1 rounded-full border px-3 text-xs font-bold text-white backdrop-blur-md transition-colors"
            style={{
              backgroundColor: showWishlistOnly ? tenant.buttonColor : "rgba(0,0,0,0.25)",
              color: showWishlistOnly ? tenant.buttonTextColor : "#fff",
              borderColor: "rgba(255,255,255,0.5)",
            }}
          >
            <Heart size={18} className={wishlist.length > 0 ? "fill-current" : ""} aria-hidden />
            {wishlist.length}
          </button>
          {tenant.contactPhone && (
            <a
              href={`tel:${tenant.contactPhone.replace(/\s+/g, "")}`}
              aria-label={lang === "en" ? "Call" : "Llamar"}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/50 bg-black/25 text-white backdrop-blur-md"
            >
              <Phone size={18} aria-hidden />
            </a>
          )}
        </div>
      </header>

      {/* Hoja con esquinas redondeadas que sube sobre la foto */}
      <main className="relative -mt-7 rounded-t-[28px]" style={{ backgroundColor: tenant.themeBgColor }}>
        {/* Identidad del local: logo flotante sobre el borde de la hoja y nombre */}
        <div className="relative mx-auto max-w-xl px-5 pb-1 pt-12">
          {tenant.logoUrl ? (
            <div
              className="absolute -top-9 left-5 flex h-[76px] w-[76px] items-center justify-center overflow-hidden rounded-2xl border-[3px] bg-white shadow-[0_8px_20px_-8px_rgba(0,0,0,0.45)]"
              style={{ borderColor: tenant.themeBgColor }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={tenant.logoUrl} alt={tenant.name} className="h-full w-full object-cover" />
            </div>
          ) : (
            <div
              className="absolute -top-9 left-5 flex h-[76px] w-[76px] items-center justify-center rounded-2xl border-[3px] bg-white text-2xl font-extrabold text-black/70 shadow-[0_8px_20px_-8px_rgba(0,0,0,0.45)]"
              style={{ borderColor: tenant.themeBgColor }}
            >
              {tenant.name.charAt(0).toUpperCase()}
            </div>
          )}
          <h1 className="line-clamp-2 text-[26px] font-extrabold leading-[1.1] tracking-tight" style={{ color: tenant.menuPageTextColor }}>
            {tenant.name}
          </h1>
          {tenant.heroTagline && (
            <p className="mt-1 line-clamp-2 text-[14px] leading-snug" style={{ color: mutedText }}>
              {tenant.heroTagline}
            </p>
          )}
        </div>

        {/* Categorías: chips con ícono, pegajosas al hacer scroll */}
        <nav ref={navRef} aria-label={lang === "en" ? "Menu categories" : "Categorías del menú"} className="sticky top-0 z-20" style={{ backgroundColor: tenant.themeBgColor }}>
          <div className="relative mx-auto max-w-xl px-5 pb-3 pt-4">
            {showLeftArrow && (
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 left-0 z-[5] w-20"
                style={{ background: `linear-gradient(to left, transparent, ${tenant.themeBgColor})` }}
              />
            )}
            {showRightArrow && (
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 right-0 z-[5] w-20"
                style={{ background: `linear-gradient(to right, transparent, ${tenant.themeBgColor})` }}
              />
            )}
            {showLeftArrow && (
              <button
                onClick={() => scrollCategoryNav("left")}
                aria-label={lang === "en" ? "See previous categories" : "Ver categorías anteriores"}
                className="absolute left-3 top-[36px] z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full shadow-[0_4px_14px_-4px_rgba(0,0,0,0.35)] before:absolute before:-inset-1 before:content-['']"
                style={{ backgroundColor: tenant.menuCardColor, color: tenant.menuPageTextColor }}
              >
                <ChevronLeft size={18} aria-hidden />
              </button>
            )}
            <div ref={categoryScrollRef} className="no-scrollbar -mx-5 -my-3 flex items-start gap-3 overflow-x-auto scroll-smooth px-5 py-3">
              {categoriesWithItems.map((cat) => {
                const active = activeCategory === cat.id;
                const Icon = categoryIcon(categoryLabel(cat));
                return (
                  <button
                    key={cat.id}
                    onClick={() => scrollToCategory(cat.id)}
                    aria-current={active ? "true" : undefined}
                    className="flex shrink-0 flex-col items-center"
                  >
                    <span
                      className="flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition-colors"
                      style={
                        active
                          ? {
                              backgroundColor: tenant.buttonColor,
                              color: tenant.buttonTextColor,
                              boxShadow: "0 8px 18px -8px rgba(0,0,0,0.45)",
                            }
                          : {
                              backgroundColor: tenant.menuCardColor,
                              color: tenant.menuPageTextColor,
                              border: "1px solid color-mix(in srgb, currentColor 8%, transparent)",
                              boxShadow: "0 4px 14px -8px rgba(0,0,0,0.2)",
                            }
                      }
                    >
                      <Icon size={17} aria-hidden />
                      {categoryLabel(cat)}
                    </span>
                    <span
                      className="mt-1.5 h-[2px] w-[72%] rounded-full"
                      style={{ backgroundColor: active ? tenant.buttonColor : "transparent" }}
                    />
                  </button>
                );
              })}
            </div>
            {showRightArrow && (
              <button
                onClick={() => scrollCategoryNav("right")}
                aria-label={lang === "en" ? "See more categories" : "Ver más categorías"}
                className="absolute right-3 top-[36px] z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full shadow-[0_4px_14px_-4px_rgba(0,0,0,0.35)] before:absolute before:-inset-1 before:content-['']"
                style={{ backgroundColor: tenant.menuCardColor, color: tenant.menuPageTextColor }}
              >
                <ChevronRight size={18} aria-hidden />
              </button>
            )}
          </div>
        </nav>

      <div className="max-w-xl mx-auto px-5">
        {featuredItems.length > 0 && (
          <section className="pt-6">
            <h2 className="text-[17px] font-bold leading-tight tracking-[-0.2px]" style={{ color: tenant.menuPageTextColor }}>
              {lang === "en" ? "Featured" : "Destacados"}
            </h2>
            <div className="mt-4 flex flex-col gap-3">{featuredItems.map((item) => renderItem(item, true))}</div>
          </section>
        )}

        {categoriesWithItems.map((cat, catIndex) => {
          const catItems = visibleItems.filter((i) => i.categoryId === cat.id);
          return (
            <section
              key={cat.id}
              ref={(el) => {
                sectionRefs.current[cat.id] = el;
              }}
              data-category-id={cat.id}
              className="pb-3 pt-6"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-[17px] font-bold leading-tight tracking-[-0.2px]" style={{ color: tenant.menuPageTextColor }}>
                  {categoryLabel(cat)}
                </h2>
                {catIndex === 0 && waiterReviewsAvailable && (
                  <button
                    type="button"
                    onClick={() => setShowWaiterReview(true)}
                    className="relative flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-semibold before:absolute before:-inset-2 before:content-['']"
                    style={{
                      borderColor: "color-mix(in srgb, currentColor 35%, transparent)",
                      color: tenant.menuPageTextColor,
                    }}
                  >
                    {lang === "en" ? "Rate" : "Calificar"}
                    <Star size={16} aria-hidden />
                  </button>
                )}
              </div>
              <div className="mt-4 flex flex-col gap-3">{catItems.map((item) => renderItem(item))}</div>
            </section>
          );
        })}

        {categoriesWithItems.length === 0 && showWishlistOnly && (
          <p className="py-10 text-sm opacity-60 text-center">Todavía no marcaste ningún plato como favorito.</p>
        )}
        {categoriesWithItems.length === 0 && !showWishlistOnly && (
          <p className="py-10 text-sm opacity-60">Este menú todavía no tiene platos.</p>
        )}

        <div className="py-6">
          {avgRating && (
            <p className="flex items-center gap-1 text-sm opacity-70 mb-4">
              <Star size={13} className="fill-amber-400 text-amber-400" aria-hidden />
              {avgRating.toFixed(1)} · {reviewCount} reseñas
            </p>
          )}
          <a
            href={`/review/${tenant.slug}`}
            className="flex items-center justify-center gap-1.5 w-full py-2.5 text-sm font-semibold rounded-full hover:brightness-105 transition-all"
            style={{ backgroundColor: tenant.buttonColor, color: tenant.buttonTextColor }}
          >
            <Star size={14} aria-hidden />
            {lang === "en" ? "Leave a review" : "Dejar una reseña"}
          </a>
        </div>

        {showWaiterReview && (
          <WaiterReviewModal
            slug={tenant.slug}
            lang={lang}
            accent={tenant.buttonColor}
            accentText={tenant.buttonTextColor}
            onClose={() => setShowWaiterReview(false)}
          />
        )}

        {hasContact && (
          <div
            className="pb-10 pt-4 border-t text-xs opacity-60 flex flex-col gap-1.5"
            style={{ borderColor: "color-mix(in srgb, currentColor 10%, transparent)", color: tenant.menuPageTextColor }}
          >
            {tenant.address && (
              <span className="flex items-center gap-1.5">
                <MapPin size={13} aria-hidden /> {tenant.address}
              </span>
            )}
            {tenant.contactPhone && (
              <span className="flex items-center gap-1.5">
                <Phone size={13} aria-hidden /> {tenant.contactPhone}
              </span>
            )}
            {tenant.contactEmail && (
              <span className="flex items-center gap-1.5">
                <Mail size={13} aria-hidden /> {tenant.contactEmail}
              </span>
            )}
          </div>
        )}
      </div>
      </main>

      {tenant.menuLeadEnabled && (
        <div className="flex justify-center px-6 pt-2">
          <button
            onClick={() => setLeadModalOpen(true)}
            className="w-full max-w-sm py-3 rounded-xl font-semibold text-sm shadow-[0_4px_20px_-8px_rgba(0,0,0,0.15)] hover:brightness-105 transition-all"
            style={{ backgroundColor: tenant.buttonColor, color: tenant.buttonTextColor }}
          >
            {tenant.menuLeadButtonLabel}
          </button>
        </div>
      )}

      <div className="flex justify-center py-6 opacity-50">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="Zertoo" className="h-4 w-auto" />
      </div>
      {tenant.orderingEnabled && <div className="h-24" />}

      <FaqChatWidget
        raised={tenant.orderingEnabled}
        tenantSlug={tenant.slug}
        buttonColor={tenant.buttonColor}
        buttonTextColor={tenant.buttonTextColor}
        themeBgColor={tenant.themeBgColor}
        themeTextColor={tenant.themeTextColor}
      />

      {zoomedItem && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setZoomedItem(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl overflow-hidden"
            style={{ backgroundColor: tenant.themeBgColor, color: tenant.themeTextColor }}
            onClick={(e) => e.stopPropagation()}
          >
            <DialogA11y onClose={() => setZoomedItem(null)} label={resolveItemName(zoomedItem, lang)} />
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomedItem.imageUrl!}
                alt={zoomedItem.name}
                className="w-full max-h-[70vh] object-contain bg-black/5"
              />
              <button
                onClick={() => setZoomedItem(null)}
                aria-label={lang === "en" ? "Close" : "Cerrar"}
                className="absolute top-3 right-3 bg-black/60 text-white rounded-full p-2 hover:bg-black/75"
              >
                <X size={18} aria-hidden />
              </button>
            </div>
            <div className="px-5 py-4">
              {/* Nombre y precio en líneas separadas — mismo motivo que en
                  la lista y en Destacados: no siempre entran juntos. */}
              <p className="text-lg font-bold">{zoomedItem.name}</p>
              {zoomedItem.status === "SOLD_OUT" ? (
                <span className="inline-block text-xs px-2 py-0.5 rounded-md bg-red-50 text-red-700 mt-1">
                  {lang === "en" ? "Sold out" : "Agotado"}
                </span>
              ) : (
                <p className="text-lg font-bold mt-0.5">{priceLabel(zoomedItem)}</p>
              )}
              {itemDescription(zoomedItem) && (
                <p className="text-sm opacity-70 mt-1.5">{itemDescription(zoomedItem)}</p>
              )}
              {/* Agregar directo desde acá — antes había que cerrar la
                  foto y volver a encontrar el mismo plato en la lista,
                  sin ninguna marca visual de cuál era. */}
              {tenant.orderingEnabled && zoomedItem.status !== "SOLD_OUT" && !zoomedItem.variablePrice && (
                <div className="flex items-center justify-end gap-2 mt-3">
                  {zoomedItem.addOns.length > 0 ? (
                    <button
                      onClick={() => {
                        const item = zoomedItem;
                        setZoomedItem(null);
                        setCustomizeItem(item);
                      }}
                      aria-label={lang === "en" ? "Customize and add to order" : "Personalizar y agregar al pedido"}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-base font-bold"
                      style={{ backgroundColor: tenant.buttonColor, color: tenant.buttonTextColor }}
                    >
                      +
                    </button>
                  ) : (
                    <>
                      {quickQuantityFor(zoomedItem.id) > 0 && (
                        <>
                          <button
                            onClick={() => quickRemove(zoomedItem.id)}
                            aria-label={lang === "en" ? "Remove one" : "Quitar uno"}
                            className="w-8 h-8 rounded-full border flex items-center justify-center text-base"
                            style={{ borderColor: "currentColor" }}
                          >
                            −
                          </button>
                          <span className="text-base font-semibold w-5 text-center">
                            {quickQuantityFor(zoomedItem.id)}
                          </span>
                        </>
                      )}
                      <button
                        onClick={() => quickAdd(zoomedItem.id)}
                        aria-label={lang === "en" ? "Add to order" : "Agregar al pedido"}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-base font-bold"
                        style={{ backgroundColor: tenant.buttonColor, color: tenant.buttonTextColor }}
                      >
                        +
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {leadModalOpen && (
        <LeadClaimModal
          slug={tenant.slug}
          rewardLabel={tenant.menuLeadButtonLabel}
          buttonColor={tenant.buttonColor}
          buttonTextColor={tenant.buttonTextColor}
          lang={lang}
          onClose={() => setLeadModalOpen(false)}
        />
      )}

      {/* Barra de pedido flotante — siempre visible si el negocio recibe pedidos */}
      {tenant.orderingEnabled && !checkoutOpen && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <div
            className="mx-auto flex max-w-xl items-center gap-3 rounded-[32px] border p-2.5 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.35)] backdrop-blur-xl backdrop-saturate-150"
            style={{
              // Vidrio: el color de la tarjeta al 80 % deja ver (desenfocado) lo que pasa por detrás.
              backgroundColor: `color-mix(in srgb, ${tenant.menuCardColor} 80%, transparent)`,
              borderColor: "color-mix(in srgb, currentColor 10%, transparent)",
              borderTopColor: "rgba(255,255,255,0.55)",
            }}
          >
            <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-black/[0.05]">
              <ShoppingCart size={24} aria-hidden />
              <span
                className="absolute -right-1.5 -top-1.5 flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold"
                style={{ backgroundColor: tenant.buttonColor, color: tenant.buttonTextColor }}
              >
                {cartCount}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold leading-tight">{lang === "en" ? "Your order" : "Tu pedido"}</p>
              <p className="truncate text-[13px]" style={{ color: mutedText }}>
                {cartCount === 0
                  ? lang === "en"
                    ? "Add items to get started"
                    : "Agrega platos para empezar"
                  : `${cartCount} ${lang === "en" ? (cartCount === 1 ? "item" : "items") : cartCount === 1 ? "ítem" : "ítems"} · ${formatCurrency(cartSubtotal, tenant.currency)}`}
              </p>
            </div>
            <button
              onClick={() => setCheckoutOpen(true)}
              disabled={cartCount === 0}
              className="flex h-12 shrink-0 items-center gap-1 rounded-full pl-5 pr-3.5 text-[15px] font-bold transition-opacity disabled:opacity-50"
              style={{ backgroundColor: tenant.buttonColor, color: tenant.buttonTextColor }}
            >
              {lang === "en" ? "View order" : "Ver pedido"}
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
        </div>
      )}

      {customizeItem && (
        <ItemCustomizeModal
          item={customizeItem}
          currency={tenant.currency}
          buttonColor={tenant.buttonColor}
          buttonTextColor={tenant.buttonTextColor}
          lang={lang}
          onClose={() => setCustomizeItem(null)}
          onAdd={(line) => {
            addCustomizedLine(line);
            setCustomizeItem(null);
          }}
        />
      )}

      {checkoutOpen && (
        <CheckoutModal
          slug={tenant.slug}
          currency={tenant.currency}
          pickupEnabled={tenant.pickupEnabled}
          deliveryEnabled={tenant.deliveryEnabled}
          deliveryFee={tenant.deliveryFee}
          minDeliveryAmount={tenant.minDeliveryAmount}
          locations={locations}
          buttonColor={tenant.buttonColor}
          buttonTextColor={tenant.buttonTextColor}
          cartLines={cartLines}
          allItems={allItems}
          subtotal={cartSubtotal}
          lineTotal={lineTotal}
          onRemoveLine={removeLine}
          language={lang}
          onClose={() => setCheckoutOpen(false)}
          onSuccess={() => {
            setCartLines([]);
            setCheckoutOpen(false);
          }}
        />
      )}
    </div>
  );
}

function LeadClaimModal({
  slug,
  rewardLabel,
  buttonColor,
  buttonTextColor,
  lang,
  onClose,
}: {
  slug: string;
  rewardLabel: string;
  buttonColor: string;
  buttonTextColor: string;
  lang: Lang;
  onClose: () => void;
}) {
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [alreadyClaimed, setAlreadyClaimed] = useState(false);

  // Un identificador propio del navegador, generado una sola vez y
  // reusado siempre — no depende de ningún dato personal, solo sirve
  // para reconocer "este mismo aparato ya reclamó antes", sin importar
  // qué correo haya escrito cada vez.
  function getDeviceToken(): string {
    const key = "zertoo_device_id";
    let token = window.localStorage.getItem(key);
    if (!token) {
      token = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.localStorage.setItem(key, token);
    }
    return token;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    try {
      const res = await fetch("/api/public/menu-leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, ...form, lang, deviceToken: getDeviceToken() }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error ?? (lang === "en" ? "Couldn't process your request" : "No se pudo procesar tu solicitud"));
        setStatus("error");
        return;
      }
      setAlreadyClaimed(Boolean(body.alreadyClaimed));
      setStatus("done");
    } catch {
      setErrorMsg(lang === "en" ? "Couldn't connect to the server. Please try again." : "No se pudo conectar con el servidor. Intenta de nuevo.");
      setStatus("error");
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm bg-white rounded-2xl p-6 text-neutral-800"
        onClick={(e) => e.stopPropagation()}
      >
        <DialogA11y onClose={onClose} label={rewardLabel} />
        {status === "done" ? (
          <div className="text-center">
            <p className="text-lg font-semibold mb-2">
              {alreadyClaimed
                ? lang === "en"
                  ? "You already claimed your reward"
                  : "Ya habías reclamado tu premio"
                : lang === "en"
                  ? "All set!"
                  : "¡Listo!"}
            </p>
            <p className="text-sm opacity-70 mb-4">
              {alreadyClaimed
                ? lang === "en"
                  ? "We resent your code by WhatsApp — check your messages."
                  : "Te reenviamos tu código por WhatsApp — revisa tus mensajes."
                : lang === "en"
                  ? "We sent your claim code by WhatsApp. Show it on your next visit."
                  : "Te mandamos tu código de canje por WhatsApp. Muéstralo en tu próxima visita."}
            </p>
            <button
              onClick={onClose}
              className="w-full py-2.5 rounded-lg text-sm font-semibold"
              style={{ backgroundColor: buttonColor, color: buttonTextColor }}
            >
              {lang === "en" ? "Close" : "Cerrar"}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <p className="text-lg font-semibold mb-1">{rewardLabel}</p>
            <p className="text-sm opacity-70 mb-2">
              {lang === "en"
                ? "Leave your info and we'll send your claim code by WhatsApp."
                : "Déjanos tus datos y te mandamos tu código de canje por WhatsApp."}
            </p>
            <input
              placeholder={lang === "en" ? "Your name" : "Tu nombre"}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 text-base"
            />
            <input
              type="email"
              placeholder={lang === "en" ? "name@email.com" : "name@correo.com"}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
              className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 text-base"
            />
            <PhoneField
              lang={lang === "en" ? "en" : "es"}
              value={form.phone}
              onChange={(phone) => setForm({ ...form, phone })}
              required
            />
            {status === "error" && <p className="text-red-600 text-sm">{errorMsg}</p>}
            <div className="flex gap-2 mt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-lg border border-neutral-200 text-sm"
              >
                {lang === "en" ? "Cancel" : "Cancelar"}
              </button>
              <button
                type="submit"
                disabled={status === "sending"}
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50"
                style={{ backgroundColor: buttonColor, color: buttonTextColor }}
              >
                {status === "sending" ? (lang === "en" ? "Sending..." : "Enviando...") : lang === "en" ? "Claim" : "Reclamar"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function CheckoutModal({
  slug,
  currency,
  pickupEnabled,
  deliveryEnabled,
  deliveryFee,
  minDeliveryAmount,
  locations,
  buttonColor,
  buttonTextColor,
  cartLines,
  allItems,
  subtotal,
  lineTotal,
  onRemoveLine,
  language,
  onClose,
  onSuccess,
}: {
  slug: string;
  currency: string;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFee: number | null;
  minDeliveryAmount: number | null;
  locations: LocationData[];
  buttonColor: string;
  buttonTextColor: string;
  cartLines: CartLine[];
  allItems: MenuItemData[];
  subtotal: number;
  lineTotal: (line: CartLine) => number;
  onRemoveLine: (lineId: string) => void;
  language: Lang;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const hasLocations = locations.length > 0;
  const [locationId, setLocationId] = useState(hasLocations ? locations[0].id : "");
  const selectedLocation = hasLocations ? locations.find((l) => l.id === locationId) ?? locations[0] : null;

  // Sin locations, el checkout se comporta exactamente igual que antes
  // (usa los valores del Tenant que ya venían como props).
  const effectivePickupEnabled = selectedLocation ? selectedLocation.pickupEnabled : pickupEnabled;
  const effectiveDeliveryEnabled = selectedLocation ? selectedLocation.deliveryEnabled : deliveryEnabled;
  const effectiveDeliveryFee = selectedLocation ? selectedLocation.deliveryFee : deliveryFee;
  const effectiveMinDeliveryAmount = selectedLocation ? selectedLocation.minDeliveryAmount : minDeliveryAmount;

  const defaultFulfillment: "PICKUP" | "DELIVERY" = effectivePickupEnabled ? "PICKUP" : "DELIVERY";
  const [fulfillment, setFulfillment] = useState<"PICKUP" | "DELIVERY">(defaultFulfillment);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [step, setStep] = useState<"form" | "code">("form");
  const [code, setCode] = useState("");
  const [channel, setChannel] = useState<"whatsapp" | "email">("email");

  // Si cambia de local y el que eligió antes ya no ofrece esa opción
  // (ej. tenía Delivery elegido y el nuevo local solo hace Pickup), se
  // reacomoda solo a lo que SÍ ofrece — nunca deja seleccionada una
  // opción inválida para el local actual.
  useEffect(() => {
    if (!selectedLocation) return;
    if (fulfillment === "PICKUP" && !selectedLocation.pickupEnabled && selectedLocation.deliveryEnabled) {
      setFulfillment("DELIVERY");
    } else if (fulfillment === "DELIVERY" && !selectedLocation.deliveryEnabled && selectedLocation.pickupEnabled) {
      setFulfillment("PICKUP");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLocation?.id]);

  const fee = fulfillment === "DELIVERY" ? (effectiveDeliveryFee ?? 0) : 0;
  const total = subtotal + fee;
  const belowMinimum =
    fulfillment === "DELIVERY" && effectiveMinDeliveryAmount !== null && subtotal < effectiveMinDeliveryAmount;

  // Delivery pide un código de verificación (WhatsApp o correo); el
  // navegador recuerda el token por teléfono para no repetirlo.
  const VERIFY_KEY = "zertoo_order_verification";
  function readStoredToken(): string | null {
    try {
      const raw = window.localStorage.getItem(VERIFY_KEY);
      if (!raw) return null;
      const stored = JSON.parse(raw) as { phone?: string; token?: string };
      return stored.phone === phone.replace(/\D/g, "") && stored.token ? stored.token : null;
    } catch {
      return null;
    }
  }

  async function requestVerificationCode() {
    setStatus("sending");
    setError("");
    try {
      const res = await fetch("/api/public/menu-orders/verify/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, phone, email, language }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? (language === "en" ? "Couldn't send the code" : "No se pudo enviar el código"));
        setStatus("error");
        return;
      }
      setChannel(body.channel === "whatsapp" ? "whatsapp" : "email");
      setCode("");
      setStep("code");
      setStatus("idle");
    } catch {
      setError(language === "en" ? "Couldn't connect to the server. Please try again." : "No se pudo conectar con el servidor. Intenta de nuevo.");
      setStatus("error");
    }
  }

  async function handleConfirmCode(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    setError("");
    try {
      const res = await fetch("/api/public/menu-orders/verify/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, code }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? (language === "en" ? "Incorrect code" : "El código no es correcto"));
        setStatus("error");
        return;
      }
      try {
        window.localStorage.setItem(VERIFY_KEY, JSON.stringify({ phone: phone.replace(/\D/g, ""), token: body.token }));
      } catch {
        // sin almacenamiento: se pedirá de nuevo la próxima vez
      }
      setStep("form");
      await placeOrder(body.token);
    } catch {
      setError(language === "en" ? "Couldn't connect to the server. Please try again." : "No se pudo conectar con el servidor. Intenta de nuevo.");
      setStatus("error");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (belowMinimum) return;
    if (fulfillment === "DELIVERY") {
      const stored = readStoredToken();
      if (!stored) {
        await requestVerificationCode();
        return;
      }
      await placeOrder(stored);
      return;
    }
    await placeOrder();
  }

  async function placeOrder(verificationToken?: string) {
    setStatus("sending");
    setError("");
    try {
      const res = await fetch("/api/public/menu-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          locationId: hasLocations ? locationId : undefined,
          customerName: name,
          customerEmail: email,
          customerPhone: phone,
          fulfillment,
          deliveryAddress: fulfillment === "DELIVERY" ? address : undefined,
          notes: orderNotes || undefined,
          language,
          verificationToken,
          items: cartLines.map((l) => ({
            menuItemId: l.menuItemId,
            quantity: l.quantity,
            addOnIds: l.addOnIds,
            notes: l.notes || undefined,
          })),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (body.code === "VERIFICATION_REQUIRED") {
          // El token guardado venció o no corresponde: pedir un código nuevo.
          try {
            window.localStorage.removeItem(VERIFY_KEY);
          } catch {
            // ignorar
          }
          await requestVerificationCode();
          return;
        }
        setError(body.error ?? (language === "en" ? "Couldn't send your order" : "No se pudo enviar tu pedido"));
        setStatus("error");
        return;
      }
      setStatus("done");
    } catch {
      setError(language === "en" ? "Couldn't connect to the server. Please try again." : "No se pudo conectar con el servidor. Intenta de nuevo.");
      setStatus("error");
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        className="w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-2xl p-6 text-neutral-800 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <DialogA11y onClose={onClose} label={language === "en" ? "Your order" : "Tu pedido"} />
        {status === "done" ? (
          <div className="text-center py-6">
            <p className="text-lg font-semibold mb-2">{language === "en" ? "Order sent!" : "¡Pedido enviado!"}</p>
            <p className="text-sm opacity-70 mb-4">
              {language === "en" ? "We sent the confirmation by email and WhatsApp." : "Te mandamos la confirmación por correo y WhatsApp."}
            </p>
            <button
              onClick={onSuccess}
              className="w-full py-2.5 rounded-lg text-sm font-semibold"
              style={{ backgroundColor: buttonColor, color: buttonTextColor }}
            >
              {language === "en" ? "Close" : "Cerrar"}
            </button>
          </div>
        ) : step === "code" ? (
          <form onSubmit={handleConfirmCode} className="flex flex-col gap-3">
            <p className="text-lg font-semibold">{language === "en" ? "Verify your order" : "Verifica tu pedido"}</p>
            <p className="text-sm opacity-70">
              {channel === "whatsapp"
                ? language === "en"
                  ? "We sent a 6-digit code to your WhatsApp."
                  : "Te mandamos un código de 6 dígitos por WhatsApp."
                : language === "en"
                  ? `We sent a 6-digit code to ${email}.`
                  : `Te mandamos un código de 6 dígitos a ${email}.`}
            </p>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              placeholder="123456"
              className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 text-base tracking-[0.3em] text-center"
            />
            {status === "error" && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-2 mt-1">
              <button
                type="button"
                onClick={() => {
                  setStep("form");
                  setStatus("idle");
                  setError("");
                }}
                className="flex-1 py-2.5 rounded-lg border border-neutral-200 text-sm"
              >
                {language === "en" ? "Back" : "Volver"}
              </button>
              <button
                type="submit"
                disabled={status === "sending" || code.length !== 6}
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50"
                style={{ backgroundColor: buttonColor, color: buttonTextColor }}
              >
                {status === "sending"
                  ? language === "en"
                    ? "Sending..."
                    : "Enviando..."
                  : language === "en"
                    ? "Verify and send order"
                    : "Verificar y enviar pedido"}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-1 rounded-full bg-neutral-800 text-white shrink-0">
                {fulfillment === "DELIVERY" ? "Delivery" : "Pickup"}
              </span>
              <p className="text-lg font-semibold">{language === "en" ? "Your order" : "Tu pedido"}</p>
            </div>

            <div className="flex flex-col gap-2 mb-2">
              {cartLines.map((line) => {
                const item = allItems.find((i) => i.id === line.menuItemId);
                if (!item) return null;
                const selectedAddOns = line.addOnIds
                  .map((id) => item.addOns.find((a) => a.id === id))
                  .filter((a): a is MenuItemAddOnData => Boolean(a));
                return (
                  <div key={line.lineId} className="flex justify-between text-sm gap-2">
                    <div className="flex-1 min-w-0">
                      <p>
                        {line.quantity}x {resolveItemName(item, language)}
                      </p>
                      {selectedAddOns.length > 0 && (
                        <p className="text-xs opacity-60 pl-3">
                          + {selectedAddOns.map((a) => a.name).join(", ")}
                        </p>
                      )}
                      {line.notes && <p className="text-xs opacity-60 pl-3">{language === "en" ? "Note" : "Nota"}: {line.notes}</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span>{formatCurrency(lineTotal(line), currency)}</span>
                      <button
                        type="button"
                        onClick={() => onRemoveLine(line.lineId)}
                        aria-label={language === "en" ? "Remove" : "Quitar"}
                        className="opacity-50 hover:opacity-100"
                      >
                        <X size={14} aria-hidden />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {hasLocations && (
              <div className="flex flex-col gap-1 mb-1">
                <label className="text-xs font-medium opacity-70">{language === "en" ? "Location" : "Ubicación"}</label>
                <select
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 text-base bg-white"
                >
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                      {loc.address ? ` — ${loc.address}` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(effectivePickupEnabled || effectiveDeliveryEnabled) && effectivePickupEnabled && effectiveDeliveryEnabled && (
              <div className="flex gap-2 mb-1">
                <button
                  type="button"
                  onClick={() => setFulfillment("PICKUP")}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border ${fulfillment === "PICKUP" ? "border-neutral-800" : "border-neutral-200"}`}
                >
                  Pickup
                </button>
                <button
                  type="button"
                  onClick={() => setFulfillment("DELIVERY")}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border ${fulfillment === "DELIVERY" ? "border-neutral-800" : "border-neutral-200"}`}
                >
                  Delivery
                </button>
              </div>
            )}

            {fulfillment === "DELIVERY" && (
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
                placeholder={language === "en" ? "Delivery address" : "Dirección de entrega"}
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 text-base"
              />
            )}

            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder={language === "en" ? "Your name" : "Tu nombre"}
              className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 text-base"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder={language === "en" ? "Your email" : "Tu correo"}
              className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 text-base"
            />
            <PhoneField lang={language === "en" ? "en" : "es"} value={phone} onChange={setPhone} required />
            <textarea
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              rows={2}
              placeholder={language === "en" ? "General order notes (optional)" : "Notas del pedido en general (opcional)"}
              className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 text-base resize-none"
            />

            {fee > 0 && (
              <div className="flex justify-between text-sm opacity-70">
                <span>{language === "en" ? "Delivery fee" : "Envío"}</span>
                <span>{formatCurrency(fee, currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold border-t border-neutral-100 pt-2">
              <span>Total</span>
              <span>{formatCurrency(total, currency)}</span>
            </div>

            {belowMinimum && (
              <p className="text-xs text-red-600">
                {language === "en"
                  ? `The minimum order for delivery is ${formatCurrency(effectiveMinDeliveryAmount!, currency)}.`
                  : `El pedido mínimo para delivery es ${formatCurrency(effectiveMinDeliveryAmount!, currency)}.`}
              </p>
            )}
            {status === "error" && <p className="text-sm text-red-600">{error}</p>}

            <div className="flex gap-2 mt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-lg border border-neutral-200 text-sm"
              >
                {language === "en" ? "Cancel" : "Cancelar"}
              </button>
              <button
                type="submit"
                disabled={status === "sending" || belowMinimum || cartLines.length === 0}
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50"
                style={{ backgroundColor: buttonColor, color: buttonTextColor }}
              >
                {status === "sending"
                  ? language === "en"
                    ? "Sending..."
                    : "Enviando..."
                  : language === "en"
                    ? "Confirm order"
                    : "Confirmar pedido"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function ItemCustomizeModal({
  item,
  currency,
  buttonColor,
  buttonTextColor,
  lang,
  onClose,
  onAdd,
}: {
  item: MenuItemData;
  currency: string;
  buttonColor: string;
  buttonTextColor: string;
  lang: Lang;
  onClose: () => void;
  onAdd: (line: Omit<CartLine, "lineId">) => void;
}) {
  const [selectedAddOnIds, setSelectedAddOnIds] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");

  function toggleAddOn(id: string) {
    setSelectedAddOnIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const addOnsTotal = selectedAddOnIds.reduce((sum, id) => {
    const addOn = item.addOns.find((a) => a.id === id);
    return sum + (addOn?.price ?? 0);
  }, 0);
  const lineTotal = (item.price + addOnsTotal) * quantity;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        className="w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-2xl p-6 text-neutral-800 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <DialogA11y onClose={onClose} label={resolveItemName(item, lang)} />
        <p className="text-lg font-semibold mb-1">{resolveItemName(item, lang)}</p>
        <p className="text-sm opacity-60 mb-4">{formatCurrency(item.price, currency)}</p>

        {item.addOns.length > 0 && (
          <div className="flex flex-col gap-2 mb-4">
            <p className="text-xs font-semibold uppercase opacity-60">{lang === "en" ? "Add-ons" : "Extras"}</p>
            {item.addOns.map((addOn) => (
              <label key={addOn.id} className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={selectedAddOnIds.includes(addOn.id)}
                    onChange={() => toggleAddOn(addOn.id)}
                    className="w-4 h-4 shrink-0"
                  />
                  <span className="min-w-0 truncate">{addOn.name}</span>
                </span>
                <span className="opacity-60 shrink-0">
                  {addOn.price > 0 ? `+${formatCurrency(addOn.price, currency)}` : lang === "en" ? "Free" : "Gratis"}
                </span>
              </label>
            ))}
          </div>
        )}

        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          placeholder={
            lang === "en" ? "Anything specific for this dish (optional), e.g. no onion" : "Algo específico para este plato (opcional), ej. sin cebolla"
          }
          className="w-full px-3 py-2.5 rounded-lg border border-neutral-200 text-base resize-none mb-4"
        />

        <div className="flex items-center justify-between mb-5">
          <span className="text-sm font-medium">{lang === "en" ? "Quantity" : "Cantidad"}</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label={lang === "en" ? "Remove one" : "Quitar uno"}
              className="w-7 h-7 rounded-full border border-neutral-200 flex items-center justify-center"
            >
              −
            </button>
            <span className="text-sm font-semibold w-4 text-center">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => q + 1)}
              aria-label={lang === "en" ? "Add one" : "Agregar uno"}
              className="w-7 h-7 rounded-full border border-neutral-200 flex items-center justify-center"
            >
              +
            </button>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-lg border border-neutral-200 text-sm"
          >
            {lang === "en" ? "Cancel" : "Cancelar"}
          </button>
          <button
            type="button"
            onClick={() => onAdd({ menuItemId: item.id, quantity, addOnIds: selectedAddOnIds, notes })}
            className="flex-1 py-2.5 rounded-lg text-sm font-semibold"
            style={{ backgroundColor: buttonColor, color: buttonTextColor }}
          >
            {lang === "en" ? "Add" : "Agregar"} · {formatCurrency(lineTotal, currency)}
          </button>
        </div>
      </div>
    </div>
  );
}
