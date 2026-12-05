import { db } from "./db";
import { hashPin } from "./pin";

// «Código de administrador»: el PIN de 4 dígitos de un usuario OWNER del
// negocio (se asigna desde Equipo), no el de quien tiene la tablet en la
// mano. Se pide antes de eliminar un pedido o un producto, para
// reembolsar y para entrar a Ventas y Ajustes en la app.

const MAX_FAILURES = 5;
const WINDOW_MS = 10 * 60_000;

// Solo cuentan los intentos fallidos: el administrador puede autorizar
// varias eliminaciones seguidas, pero un PIN de 4 dígitos (10.000
// combinaciones) no se puede adivinar probando.
const failures = new Map<string, { count: number; resetAt: number }>();

export type AdminPinResult =
  | { ok: true; adminId: string }
  | { ok: false; status: number; code: "RATE_LIMITED" | "WRONG_ADMIN_PIN"; error: string; retryAfterSeconds?: number };

export async function checkAdminPin(tenantId: string, userId: string, pin: string): Promise<AdminPinResult> {
  const now = Date.now();
  let bucket = failures.get(userId);
  if (!bucket || bucket.resetAt < now) {
    bucket = { count: 0, resetAt: now + WINDOW_MS };
    failures.set(userId, bucket);
  }
  if (bucket.count >= MAX_FAILURES) {
    return {
      ok: false,
      status: 429,
      code: "RATE_LIMITED",
      error: "Demasiados intentos. Espera unos minutos e intenta de nuevo.",
      retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000),
    };
  }

  // Se cuenta antes de consultar, para que varios intentos a la vez no
  // se salten el límite; si el código es correcto, se descuenta.
  bucket.count++;
  const admin = await db.user.findFirst({
    where: { tenantId, role: "OWNER", pinHash: hashPin(pin) },
    select: { id: true },
  });
  if (!admin) return { ok: false, status: 400, code: "WRONG_ADMIN_PIN", error: "Código de administrador incorrecto" };
  bucket.count--;
  return { ok: true, adminId: admin.id };
}
