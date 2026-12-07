import { db } from "./db";
import { hashPin } from "./pin";

// El sello del local lo confirma alguien del equipo con su PIN de 4 dígitos (el
// mismo de la tablet). El código de administrador (OWNER) no sirve aquí: se
// escribe en el teléfono del cliente y es el que autoriza reembolsos.

/** Solo se pide si el negocio ya asignó algún PIN: nadie se queda sin poder dar sellos. */
export async function stampNeedsPin(tenantId: string): Promise<boolean> {
  return (await db.user.count({ where: { tenantId, role: "STAFF", pinHash: { not: null } } })) > 0;
}

// Es una dirección pública y el PIN tiene 4 dígitos, así que se limitan los
// intentos fallidos. El tope por negocio vale aunque quien prueba cambie de IP.
const failures = new Map<string, { count: number; resetAt: number }>();

function bucket(key: string, windowMs: number) {
  const now = Date.now();
  let b = failures.get(key);
  if (!b || b.resetAt < now) {
    b = { count: 0, resetAt: now + windowMs };
    failures.set(key, b);
  }
  return b;
}

export type StampPinResult = "ok" | "pin_required" | "wrong_pin" | "too_many_attempts";

export async function checkStampPin(tenantId: string, ip: string, pin: unknown): Promise<StampPinResult> {
  if (typeof pin !== "string" || !/^\d{4}$/.test(pin)) return "pin_required";

  const byIp = bucket(`${tenantId}:${ip}`, 15 * 60_000);
  if (byIp.count >= 5) return "too_many_attempts";
  const byTenant = bucket(tenantId, 60 * 60_000);
  if (byTenant.count >= 20) return "too_many_attempts";

  // Se cuenta antes de consultar, para que varios intentos a la vez no se
  // salten el límite; si el PIN es correcto, se descuenta.
  byIp.count++;
  byTenant.count++;
  const staff = await db.user.findFirst({
    where: { tenantId, role: "STAFF", pinHash: hashPin(pin) },
    select: { id: true },
  });
  if (!staff) return "wrong_pin";
  byIp.count--;
  byTenant.count--;
  return "ok";
}
