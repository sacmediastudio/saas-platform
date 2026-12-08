import type { Prisma } from "@prisma/client";
import { db } from "./db";

/** Nombre de un empleado del negocio, para guardar quién abrió una cuenta. */
export async function userName(tenantId: string, userId: string, client: Prisma.TransactionClient = db) {
  const user = await client.user.findFirst({ where: { id: userId, tenantId }, select: { name: true } });
  return user?.name ?? null;
}
