import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission, requireTenant } from "@/lib/auth";
import { TIMEZONES } from "@/lib/timezone";
import { geocodeAddress, isGeocodingConfigured } from "@/lib/geocoding";
import { getEnabledModules } from "@/lib/modules";
import { authRoute } from "@/lib/api-route";

const CURRENCIES = ["USD", "EUR", "MXN", "COP", "ARS", "CLP", "PEN", "BRL", "AWG"] as const;

// Mismos 26 valores que el enum NowCategory de Prisma — tienen que
// coincidir exacto. Solo restaurantes — Zertoo Eats quedó enfocado
// exclusivamente ahí.
const NOW_CATEGORIES = [
  "ITALIAN",
  "FRENCH",
  "LOCAL",
  "COLOMBIAN",
  "MEXICAN",
  "INTERNATIONAL",
  "ASIAN",
  "JAPANESE",
  "CHINESE",
  "INDIAN",
  "STEAKHOUSE",
  "SEAFOOD",
  "SUSHI",
  "PIZZERIA",
  "BURGERS",
  "FAST_FOOD",
  "BBQ_GRILL",
  "CAFE",
  "BAKERY_PASTRY",
  "BREAKFAST_BRUNCH",
  "ICE_CREAM_GELATO",
  "DESSERTS",
  "VEGETARIAN_VEGAN",
  "BAR_PUB",
  "BEACH_BAR",
  "FOOD_TRUCK",
] as const;

// Mismos 4 valores que el enum NowPriceRange de Prisma.
const NOW_PRICE_RANGES = ["BUDGET", "MODERATE", "EXPENSIVE", "LUXURY"] as const;

// Mismos 10 valores que el enum NowSecondaryCategory de Prisma.
const NOW_SECONDARY_CATEGORIES = [
  "SUNSET",
  "OCEANFRONT",
  "ON_THE_BEACH",
  "ROOFTOP",
  "FEET_IN_THE_WATER",
  "CHEFS_TABLE",
  "PRIVATE_DINING",
  "LIVE_MUSIC",
  "LOCAL_EXPERIENCE",
  "UNDER_THE_STARS",
] as const;

const updateSchema = z
  .object({
    name: z.string().min(1).optional(),
    logoUrl: z.string().min(1).nullable().optional(),
    heroImageUrl: z.string().min(1).nullable().optional(),
    heroTagline: z.string().max(200).nullable().optional(),
    menuShowPhotos: z.boolean().optional(),
    contactEmail: z.string().email().nullable().optional().or(z.literal("")),
    contactPhone: z.string().nullable().optional(),
    address: z.string().nullable().optional(),
    alertLanguage: z.enum(["es", "en"]).optional(),
    currency: z.enum(CURRENCIES).optional(),
    secondaryCurrencyCode: z.enum(CURRENCIES).nullable().optional(),
    secondaryCurrencyRate: z.number().positive().nullable().optional(),
    tipsEnabled: z.boolean().optional(),
    tipPercents: z.array(z.number().int().min(1).max(100)).min(1).max(4).optional(),
    timezone: z.enum(TIMEZONES).optional(),
    themeBgColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Color inválido")
      .optional(),
    themeTextColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Color inválido")
      .optional(),
    buttonColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Color inválido")
      .optional(),
    buttonTextColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Color inválido")
      .optional(),
    menuCardColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Color inválido")
      .optional(),
    menuPageTextColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Color inválido")
      .optional(),
    nowEnabled: z.boolean().optional(),
    nowCategory: z.enum(NOW_CATEGORIES).nullable().optional(),
    nowSecondaryCategory: z.enum(NOW_SECONDARY_CATEGORIES).nullable().optional(),
    nowPriceRange: z.enum(NOW_PRICE_RANGES).nullable().optional(),
    googleMapsUrl: z
      .string()
      .url("El enlace de Google Maps no es válido — pega el enlace completo (tiene que empezar con https://), no la dirección en texto.")
      .nullable()
      .optional()
      .or(z.literal("")),
    nowReservationUrl: z
      .string()
      .url("El enlace de reservas no es válido — pega el enlace completo (tiene que empezar con https://).")
      .nullable()
      .optional()
      .or(z.literal("")),
  })
  .refine((data) => !data.nowEnabled || data.nowCategory, {
    message: "Elige una categoría para aparecer en Zertoo Eats.",
    path: ["nowCategory"],
  });

// Código que el panel usa para mostrar el error en el idioma elegido, según
// el campo que falló.
function settingsErrorCode(field: unknown): string {
  if (typeof field !== "string") return "invalidData";
  if (field.endsWith("Color")) return "invalidColor";
  const codes: Record<string, string> = {
    name: "missingBusinessName",
    contactEmail: "invalidContactEmail",
    heroTagline: "taglineTooLong",
    secondaryCurrencyRate: "invalidRate",
    tipPercents: "invalidTipPercents",
    googleMapsUrl: "invalidMapsUrl",
    nowReservationUrl: "invalidReservationUrl",
    nowCategory: "chooseEatsCategory",
  };
  return codes[field] ?? "invalidData";
}

export const GET = authRoute(async function GET() {
  const session = await requireTenant();
  const tenant = await db.tenant.findUnique({ where: { id: session.tenantId } });
  if (!tenant) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  return NextResponse.json({ tenant });
});

export const PATCH = authRoute(async function PATCH(req: NextRequest) {
  const session = await requirePermission("SETTINGS");
  const parsed = updateSchema.safeParse(await req.json());
  if (!parsed.success) {
    // El frontend solo sabe mostrar un mensaje si "error" es un string
    // (ver handleSave en settings-form.tsx) — mandar el objeto crudo de
    // zod acá hacía que CUALQUIER campo inválido cayera silenciosamente
    // en el mensaje genérico, sin decir cuál era el problema real.
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      { error: firstIssue?.message || "Datos inválidos", code: settingsErrorCode(firstIssue?.path[0]) },
      { status: 400 }
    );
  }

  const existing = await db.tenant.findUnique({ where: { id: session.tenantId } });
  if (!existing) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // Validación real en el servidor, no solo esconder el checkbox en la
  // interfaz — Zertoo Eats es solo para negocios con el módulo de Menú
  // activo, sin importar qué mande la solicitud.
  const effectiveNowEnabled = parsed.data.nowEnabled ?? existing.nowEnabled;
  if (effectiveNowEnabled && !getEnabledModules(existing).includes("RESTAURANT")) {
    return NextResponse.json(
      { error: "Zertoo Eats es solo para negocios con el módulo de Menú activo.", code: "eatsNeedsMenu" },
      { status: 400 }
    );
  }

  // "" para contactEmail significa "lo estoy borrando" — lo normalizamos a null.
  const data: typeof parsed.data & { latitude?: number; longitude?: number } = { ...parsed.data };
  if (data.contactEmail === "") data.contactEmail = null;
  if (data.googleMapsUrl === "") data.googleMapsUrl = null;
  if (data.nowReservationUrl === "") data.nowReservationUrl = null;
  // Sin repetidos y de menor a mayor, como se ven en los botones.
  if (data.tipPercents) data.tipPercents = Array.from(new Set(data.tipPercents)).sort((a, b) => a - b);

  // Geocodifica la dirección — solo cuando hace falta: al activar
  // Zertoo Eats por primera vez (sin coordenadas todavía), o si la
  // dirección cambió mientras ya estaba activo. No se llama en cada
  // guardado de ajustes, solo cuando el resultado podría haber
  // cambiado — así el volumen de llamadas se queda bajo.
  const effectiveAddress = data.address !== undefined ? data.address : existing.address;
  const addressChanged = data.address !== undefined && data.address !== existing.address;

  if (isGeocodingConfigured() && effectiveNowEnabled && effectiveAddress && (addressChanged || existing.latitude === null)) {
    const coords = await geocodeAddress(effectiveAddress);
    if (coords) {
      data.latitude = coords.lat;
      data.longitude = coords.lng;
    }
    // Si falla, no bloqueamos el guardado del resto de los ajustes —
    // el negocio igual queda activo en Zertoo Eats, solo que sin
    // coordenadas todavía (no aparece en "cerca de mí" hasta que se
    // resuelva, pero sí en el resto del directorio).
  }

  const tenant = await db.tenant.update({ where: { id: session.tenantId }, data });
  return NextResponse.json({ tenant });
});
