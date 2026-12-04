import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import jwt from "jsonwebtoken";
import { db } from "./db";
import { type PermissionKey } from "./permissions";

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const COOKIE_NAME = "session";

// Sin definir, la cookie queda "host-only" (funciona en localhost sin tocar
// nada). En producción se configura a ".zertoo.app" para que la MISMA sesión
// sea válida en cualquier subdominio (zertoo.app, orders.zertoo.app) — sin
// esto, alguien logueado en el dashboard tendría que loguearse de nuevo en
// Zertoo Orders.
const COOKIE_DOMAIN = process.env.SESSION_COOKIE_DOMAIN;
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

/** Mismas opciones en los 3 lugares que fijan la sesión (signup/login/reset) — un solo lugar para no desincronizarlas. */
export function sessionCookieOptions(maxAge: number = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    ...(COOKIE_DOMAIN ? { domain: COOKIE_DOMAIN } : {}),
    maxAge,
  };
}

/** Para logout — mismo domain/path que sessionCookieOptions(), si no coinciden el navegador no la borra de verdad. */
export function clearedSessionCookieOptions() {
  return {
    path: "/",
    ...(COOKIE_DOMAIN ? { domain: COOKIE_DOMAIN } : {}),
    maxAge: 0,
  };
}

export interface SessionPayload {
  userId: string;
  tenantId: string;
  role: "OWNER" | "STAFF";
}

export function signSession(payload: SessionPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

export function verifySession(token: string): SessionPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as SessionPayload;
  } catch {
    return null;
  }
}

/**
 * Lee la sesión actual — cookie httpOnly (web) o header Authorization
 * Bearer (app nativa, que no tiene cookie jar de navegador). Se prueba
 * el header primero porque es más barato de leer y porque un cliente
 * nativo nunca manda la cookie; el resto de la app (requireTenant,
 * requireOwner, requirePermission, etc.) no se entera del cambio, todos
 * pasan por acá.
 */
export async function getSession(): Promise<SessionPayload | null> {
  const authHeader = headers().get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return verifySession(authHeader.slice("Bearer ".length));
  }
  const token = cookies().get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySession(token);
}

/**
 * Punto único por el que toda query autenticada obtiene su tenantId.
 * Nunca confíes en un tenantId que venga del body/query del cliente:
 * siempre derívalo de la sesión, para que un tenant jamás pueda leer
 * o escribir datos de otro.
 */
export async function requireTenant(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) {
    throw new Response(JSON.stringify({ error: "No autenticado" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  return session;
}

/**
 * Igual que requireTenant(), pero además exige que la sesión sea del
 * dueño (OWNER) — para lo que nunca debería poder hacer un STAFF así
 * tenga todos los permisos activados, porque le daría forma de
 * escalar su propio acceso: administrar al resto del staff (crear
 * cuentas, tocar sus permisos, borrarlas). El chequeo de rol vive acá,
 * en el server, a propósito — nunca alcanza con solo esconder el
 * botón en el frontend.
 */
export async function requireOwner(): Promise<SessionPayload> {
  const session = await requireTenant();
  if (session.role !== "OWNER") {
    throw new Response(JSON.stringify({ error: "Esta acción solo puede hacerla el dueño del negocio." }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
  return session;
}

/**
 * Igual que requireTenant(), pero además exige el permiso puntual
 * `perm` — para las secciones del dashboard que el dueño puede
 * activar/desactivar por staff desde /dashboard/team (facturación,
 * módulos, ajustes del negocio, pedidos, menú, etc). El OWNER siempre
 * pasa, sin importar qué tenga guardado en `permissions` — ese campo
 * solo es significativo para STAFF. Se lee de la base y no del JWT
 * porque el dueño puede cambiarle los permisos a alguien que ya tiene
 * una sesión abierta, y tiene que aplicarse en el próximo request, no
 * recién cuando esa persona vuelva a iniciar sesión.
 */
export async function requirePermission(perm: PermissionKey): Promise<SessionPayload> {
  const session = await requireTenant();
  if (session.role === "OWNER") return session;

  const user = await db.user.findUnique({ where: { id: session.userId }, select: { permissions: true } });
  if (!user?.permissions.includes(perm)) {
    throw new Response(JSON.stringify({ error: "No tienes permiso para acceder a esta sección.", code: "noPermission" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
  return session;
}

/**
 * Para usar directo en un Server Component de página (no en un route
 * handler): mismo chequeo que requirePermission(), pero en vez de
 * tirar una Response cruda — que en una página renderiza como error
 * feo, no como un 403 prolijo — manda a un STAFF sin ese permiso de
 * vuelta a /dashboard con un redirect normal. Un STAFF que entra a la
 * URL a mano sin tener el toggle activado rebota acá, no solo cuando
 * el link ya está escondido/gris en el nav.
 */
export async function requirePagePermission(perm: PermissionKey): Promise<SessionPayload> {
  const session = await requireTenant();
  if (session.role === "OWNER") return session;

  const user = await db.user.findUnique({ where: { id: session.userId }, select: { permissions: true } });
  if (!user?.permissions.includes(perm)) {
    redirect("/dashboard");
  }
  return session;
}

export const sessionCookieName = COOKIE_NAME;
