// Cómo quiere recibir los tickets quien consulta /api/print-bridge/jobs.
//   "escpos": documentos en bloques (programa de computadora, versión 2.1 o más).
//   "image":  tickets dibujados como imagen (app de iPad).
//   "text":   texto plano en `jobs` (programa de computadora viejo).
export type PrintFormat = "escpos" | "image" | "text";

// El programa de computadora antiguo se identifica como "node" (el `fetch` de Node).
const OLD_BRIDGE_UA = /^(node|undici)\b/i;

/**
 * Las instalaciones de la app de iPad no siempre se identifican como "CFNetwork",
 * así que no se les exige: la app es el cliente por defecto y recibe imágenes.
 * Solo el programa antiguo, que no entiende imágenes, sigue recibiendo texto.
 * `X-Print-Format` (escpos, image o text) manda sobre cualquier suposición.
 */
export function printFormatFor(headers: { get(name: string): string | null }): PrintFormat {
  const asked = (headers.get("x-print-format") ?? "").trim().toLowerCase();
  if (asked === "escpos" || asked === "image" || asked === "text") return asked;
  return OLD_BRIDGE_UA.test((headers.get("user-agent") ?? "").trim()) ? "text" : "image";
}
