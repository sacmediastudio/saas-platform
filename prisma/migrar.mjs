// Aplica las migraciones al arrancar. Reemplaza a `prisma db push --accept-data-loss`,
// que podía borrar columnas o tablas sin preguntar.
//
// La base de producción se creó con `db push`: ya tiene las tablas, pero no el
// historial de migraciones. La primera vez solo se anota 0_init como aplicada
// (sin ejecutar su SQL). Después, `migrate deploy` aplica únicamente lo pendiente.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { PrismaClient } from "@prisma/client";

const cli = createRequire(import.meta.url).resolve("prisma/build/index.js");

function prisma(...args) {
  const { status } = spawnSync(process.execPath, [cli, ...args], { stdio: "inherit" });
  if (status !== 0) {
    console.error(`Falló "prisma ${args.join(" ")}". La aplicación no arranca.`);
    process.exit(status ?? 1);
  }
}

async function faltaAnotarBase() {
  const db = new PrismaClient();
  try {
    const [estado] = await db.$queryRaw`
      SELECT to_regclass('public.tenants') IS NOT NULL AS "conTablas",
             to_regclass('public._prisma_migrations') IS NOT NULL AS "conHistorial"`;
    // Base vacía: `migrate deploy` crea todo desde cero.
    if (!estado.conTablas) return false;
    if (!estado.conHistorial) return true;
    const aplicada = await db.$queryRaw`
      SELECT 1 FROM public._prisma_migrations
      WHERE migration_name = '0_init' AND finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    return aplicada.length === 0;
  } finally {
    await db.$disconnect();
  }
}

if (await faltaAnotarBase()) {
  console.log("Base existente sin historial: se anota 0_init como ya aplicada.");
  prisma("migrate", "resolve", "--applied", "0_init");
}
prisma("migrate", "deploy");
