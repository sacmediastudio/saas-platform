import { db } from "./db";
import { hashPin } from "./pin";

// PIN de quien va a trabajar en la caja. Vale el del dueño o el de una cuenta
// del equipo con permiso de Pedidos (un mesero sin ese permiso no abre la caja),
// sin importar con qué cuenta haya entrado la tablet.

const MAX_FAILURES = 5;
const WINDOW_MS = 10 * 60_000;
const failures = new Map<string, { count: number; resetAt: number }>();

export type CashPerson = { id: string; name: string; waiter: boolean };

export type CashPinResult =
  | { ok: true; person: CashPerson }
  | { ok: false; status: number; code: "WRONG_PIN" | "NOT_CASHIER" | "NO_PINS" | "RATE_LIMITED"; error: string };

export async function checkCashPin(tenantId: string, userId: string, pin: string): Promise<CashPinResult> {
  const now = Date.now();
  let bucket = failures.get(userId);
  if (!bucket || bucket.resetAt < now) {
    bucket = { count: 0, resetAt: now + WINDOW_MS };
    failures.set(userId, bucket);
  }
  if (bucket.count >= MAX_FAILURES) {
    return { ok: false, status: 429, code: "RATE_LIMITED", error: "Demasiados intentos. Espera unos minutos e intenta de nuevo." };
  }

  // Se cuenta antes de consultar, para que varios intentos a la vez no se
  // salten el límite; si el PIN es correcto, se descuenta.
  bucket.count++;
  const user = await db.user.findFirst({
    where: { tenantId, pinHash: hashPin(pin) },
    select: { id: true, name: true, role: true, permissions: true },
  });
  const owner = user?.role === "OWNER";
  if (!user) {
    const anyPin = await db.user.count({ where: { tenantId, pinHash: { not: null } } });
    return anyPin
      ? { ok: false, status: 400, code: "WRONG_PIN", error: "PIN incorrecto" }
      : { ok: false, status: 400, code: "NO_PINS", error: "El negocio todavía no tiene ningún PIN" };
  }
  if (!owner && !user.permissions.includes("ORDERS")) {
    return { ok: false, status: 400, code: "NOT_CASHIER", error: "Esa persona no tiene permiso para abrir la caja" };
  }
  bucket.count--;
  return { ok: true, person: { id: user.id, name: user.name, waiter: owner || user.permissions.includes("WAITER") } };
}
