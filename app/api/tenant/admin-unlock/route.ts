import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/auth";
import { withAuthErrors } from "@/lib/api-route";
import { checkAdminPin } from "@/lib/admin-pin";

const schema = z.object({ pin: z.string().regex(/^\d{4}$/) });

// POST /api/tenant/admin-unlock — valida el código de administrador para
// abrir las secciones protegidas de Zertoo Orders (Ventas y Ajustes).
// Errores con 400/429 (nunca 401, que en la app cierra la sesión) y un
// `code` estable.
export async function POST(req: NextRequest) {
  return withAuthErrors(async () => {
    const session = await requireTenant();

    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Código inválido", code: "INVALID_PIN_FORMAT" }, { status: 400 });

    // Sin ningún código asignado, «incorrecto» confundiría: hay que
    // decir dónde se crea.
    const configured = await db.user.count({ where: { tenantId: session.tenantId, role: "OWNER", pinHash: { not: null } } });
    if (configured === 0) {
      return NextResponse.json({ error: "El negocio no tiene código de administrador", code: "NO_ADMIN_PIN" }, { status: 400 });
    }

    const admin = await checkAdminPin(session.tenantId, session.userId, parsed.data.pin);
    if (!admin.ok) return NextResponse.json({ error: admin.error, code: admin.code }, { status: admin.status });

    return NextResponse.json({ ok: true });
  });
}
