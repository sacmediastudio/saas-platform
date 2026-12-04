import { NextResponse } from "next/server";

// requireTenant()/requireOwner()/requirePermission() (ver lib/auth.ts),
// requireModuleEnabled(), requireAdmin() y requirePrintBridgeAuth() tiran
// un `Response` crudo cuando no hay sesión o permiso. Next.js App Router
// NO lo convierte solo en la respuesta HTTP (a diferencia de
// redirect()/notFound(), que sí reconoce): sin envolver el handler, queda
// como excepción no atrapada y el cliente recibe un 500 vacío en vez del
// 401/403 con su JSON de error. Toda ruta que use uno de esos helpers
// tiene que pasar por authRoute() o withAuthErrors().
export async function withAuthErrors<T extends Response>(
  handler: () => Promise<T>,
  extraHeaders?: Record<string, string>
): Promise<T | NextResponse> {
  try {
    return await handler();
  } catch (err) {
    if (err instanceof Response) {
      const body = await err.text();
      return new NextResponse(body, { status: err.status, headers: { ...Object.fromEntries(err.headers), ...extraHeaders } });
    }
    throw err;
  }
}

// Envuelve un handler completo, sin cambiar sus parámetros:
//   export const GET = authRoute(async function GET(req: NextRequest) { ... });
// En rutas que se llaman desde otro dominio, `extraHeaders` lleva el CORS
// para que el navegador también pueda leer el error.
export function authRoute<A extends unknown[], T extends Response>(
  handler: (...args: A) => Promise<T>,
  extraHeaders?: Record<string, string>
) {
  return (...args: A) => withAuthErrors(() => handler(...args), extraHeaders);
}
