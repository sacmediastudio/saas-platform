// Convierte los reels a un MP4 liviano para que carguen rápido: máximo
// 1080×1920 (un video en 4K baja a 1080p, uno más chico no se agranda),
// H.264 con un tope de 4,5 Mbps y el índice al inicio del archivo.
//
// Corre en el mismo servidor, de a un video por vez y después de responder
// al navegador. Si algo falla (o el servidor se reinicia a mitad), el reel
// sigue publicado con el archivo original y queda como pendiente; desde el
// panel de administración se pueden volver a procesar los pendientes.
// El archivo original se conserva en el almacenamiento.

import { execFile } from "child_process";
import { mkdtemp, rm, stat } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { promisify } from "util";
import { db } from "@/lib/db";
import { deleteObject, downloadObjectToFile, keyFromPublicUrl, publicUrlFor, uploadImmutableFile } from "@/lib/s3";
import { REEL_OPTIMIZED_SUFFIX } from "@/lib/reels";

const run = promisify(execFile);

const MAX_SHORT_SIDE = 1080;
const MAX_LONG_SIDE = 1920;
const FFMPEG_TIMEOUT_MS = 5 * 60 * 1000;
// Tope de hilos: en un servidor con muchos núcleos, ffmpeg abre uno por
// núcleo y se dispara el uso de memoria.
const THREADS = "4";
const HDR_TRANSFERS = ["arib-std-b67", "smpte2084"]; // HLG (iPhone) y PQ

/** Claves del bucket que pertenecen al video de un reel: el publicado y, si está convertido, su original. */
export function reelVideoKeys(videoUrl: string, requiredPrefix: string): string[] {
  const key = keyFromPublicUrl(videoUrl, requiredPrefix);
  if (!key) return [];
  return key.endsWith(REEL_OPTIMIZED_SUFFIX) ? [key, key.slice(0, -REEL_OPTIMIZED_SUFFIX.length)] : [key];
}

export interface VideoTools {
  ffmpeg: boolean;
  hdr: boolean; // hace falta el filtro zscale para convertir HDR sin deslavar los colores
}

export async function getVideoTools(): Promise<VideoTools> {
  try {
    const [{ stdout }] = await Promise.all([run("ffmpeg", ["-hide_banner", "-filters"]), run("ffprobe", ["-version"])]);
    return { ffmpeg: true, hdr: /\szscale\s/.test(stdout) && /\stonemap\s/.test(stdout) };
  } catch {
    return { ffmpeg: false, hdr: false };
  }
}

interface Probe {
  codec: string;
  pixFmt: string;
  width: number; // como se ve en pantalla (ya con la rotación del teléfono)
  height: number;
  fps: number;
  hdr: boolean;
}

// Solo se aceptan archivos locales en formato MP4/MOV: el contenido lo
// sube un usuario y no debe poder hacer que ffmpeg abra otras direcciones.
const SAFE_INPUT = ["-protocol_whitelist", "file", "-f", "mov"];

async function probe(file: string): Promise<Probe> {
  const { stdout } = await run(
    "ffprobe",
    [
      "-v", "error", ...SAFE_INPUT, "-select_streams", "v:0",
      "-show_entries", "stream=codec_name,pix_fmt,width,height,avg_frame_rate,color_transfer:stream_side_data=rotation",
      "-of", "json", file,
    ],
    { timeout: 60_000 }
  );
  const s = JSON.parse(stdout).streams?.[0];
  if (!s?.width || !s?.height) throw new Error("El archivo no tiene video");
  const rotation = Number(s.side_data_list?.find((d: { rotation?: number }) => d.rotation !== undefined)?.rotation ?? 0);
  const sideways = Math.abs(rotation) % 180 === 90;
  const [num, den] = String(s.avg_frame_rate ?? "0/1").split("/").map(Number);
  return {
    codec: s.codec_name,
    pixFmt: s.pix_fmt,
    width: sideways ? s.height : s.width,
    height: sideways ? s.width : s.height,
    fps: den ? num / den : 0,
    hdr: HDR_TRANSFERS.includes(s.color_transfer),
  };
}

function transcodeArgs(input: string, output: string, source: Probe): string[] {
  const filters: string[] = [];
  if (source.fps > 61) filters.push("fps=60");
  filters.push(
    `scale=w='min(${MAX_SHORT_SIDE},iw)':h='min(${MAX_LONG_SIDE},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos` +
      (source.hdr ? "" : ":out_range=tv")
  );
  if (source.hdr) {
    filters.push(
      "zscale=t=linear:npl=100",
      "format=gbrpf32le",
      "zscale=p=bt709",
      "tonemap=tonemap=hable:desat=0",
      "zscale=t=bt709:m=bt709:r=tv"
    );
  }
  filters.push("format=yuv420p");

  return [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
    "-threads", THREADS, ...SAFE_INPUT, "-i", input,
    "-map", "0:v:0", "-map", "0:a:0?",
    // Sin los datos del archivo original (por ejemplo, la ubicación GPS del teléfono).
    "-map_metadata", "-1",
    "-vf", filters.join(","),
    "-c:v", "libx264", "-preset", "medium", "-profile:v", "high",
    "-crf", "23", "-maxrate", "4500k", "-bufsize", "9000k", "-threads", THREADS,
    "-color_range", "tv",
    ...(source.hdr ? ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"] : []),
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    output,
  ];
}

// Para un video que ya venía liviano: se copia tal cual y solo se mueve el índice al inicio.
function remuxArgs(input: string, output: string): string[] {
  return [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
    ...SAFE_INPUT, "-i", input,
    "-map", "0:v:0", "-map", "0:a:0?", "-map_metadata", "-1",
    "-c", "copy", "-movflags", "+faststart",
    output,
  ];
}

export async function optimizeReel(reelId: string): Promise<"done" | "skipped"> {
  const reel = await db.reel.findUnique({ where: { id: reelId } });
  if (!reel) return "skipped";
  const sourceKey = keyFromPublicUrl(reel.videoUrl, `${reel.tenantId}/reels/`);
  if (!sourceKey || sourceKey.endsWith(REEL_OPTIMIZED_SUFFIX)) return "skipped";

  const tools = await getVideoTools();
  if (!tools.ffmpeg) throw new Error("ffmpeg no está instalado en el servidor");

  const dir = await mkdtemp(path.join(tmpdir(), "reel-"));
  try {
    const input = path.join(dir, "original");
    const output = path.join(dir, "1080p.mp4");
    await downloadObjectToFile(sourceKey, input);
    const source = await probe(input);
    if (source.hdr && !tools.hdr) throw new Error("Video HDR y el ffmpeg del servidor no tiene zscale");

    const limits = { timeout: FFMPEG_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 };
    await run("ffmpeg", transcodeArgs(input, output, source), limits);
    let size = (await stat(output)).size;

    // Si convertirlo no lo hace más liviano y el original ya sirve en
    // cualquier teléfono y navegador, se publica el original reordenado.
    const alreadyCompatible =
      source.codec === "h264" &&
      ["yuv420p", "yuvj420p"].includes(source.pixFmt) &&
      !source.hdr &&
      Math.min(source.width, source.height) <= MAX_SHORT_SIDE &&
      Math.max(source.width, source.height) <= MAX_LONG_SIDE;
    if (alreadyCompatible && size >= (await stat(input)).size) {
      await run("ffmpeg", remuxArgs(input, output), limits);
      size = (await stat(output)).size;
    }

    const result = await probe(output);
    const newKey = `${sourceKey}${REEL_OPTIMIZED_SUFFIX}`;
    await uploadImmutableFile(newKey, output, "video/mp4");
    // Solo se cambia si el reel sigue existiendo y con el mismo archivo.
    const { count } = await db.reel.updateMany({
      where: { id: reel.id, videoUrl: reel.videoUrl },
      data: { videoUrl: publicUrlFor(newKey), sizeBytes: size, mimeType: "video/mp4", width: result.width, height: result.height },
    });
    if (count === 0) {
      await deleteObject(newKey);
      return "skipped";
    }
    console.log(`Reel ${reel.id} convertido: ${reel.sizeBytes} → ${size} bytes`);
    return "done";
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Una sola cola por proceso (en globalThis: cada ruta de Next puede cargar
// su propia copia de este módulo).
interface Queue {
  chain: Promise<void>;
  waiting: Set<string>;
  failed: Map<string, string>;
}
const globalQueue = globalThis as unknown as { reelQueue?: Queue };
const queue: Queue = (globalQueue.reelQueue ??= { chain: Promise.resolve(), waiting: new Set(), failed: new Map() });

export function queueReelOptimization(reelId: string): void {
  if (queue.waiting.has(reelId)) return;
  queue.waiting.add(reelId);
  queue.failed.delete(reelId);
  queue.chain = queue.chain.then(async () => {
    try {
      await optimizeReel(reelId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      queue.failed.set(reelId, message.slice(-300));
      console.error(`No se pudo convertir el reel ${reelId}:`, message);
    } finally {
      queue.waiting.delete(reelId);
    }
  });
}

export async function reelOptimizationStatus() {
  const [tools, reels] = await Promise.all([getVideoTools(), db.reel.findMany({ select: { id: true, videoUrl: true } })]);
  const pendingIds = reels.filter((r) => !r.videoUrl.endsWith(REEL_OPTIMIZED_SUFFIX)).map((r) => r.id);
  return {
    ...tools,
    total: reels.length,
    pendingIds,
    pending: pendingIds.length,
    processing: pendingIds.filter((id) => queue.waiting.has(id)).length,
    failed: pendingIds.filter((id) => queue.failed.has(id)).length,
    lastError: pendingIds.map((id) => queue.failed.get(id)).filter(Boolean).pop() ?? null,
  };
}
