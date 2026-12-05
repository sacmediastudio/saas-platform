import { S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createWriteStream } from "fs";
import { readFile } from "fs/promises";
import type { Readable } from "stream";
import { pipeline } from "stream/promises";

// Funciona igual para AWS S3 que para Cloudflare R2 (y cualquier otro
// storage compatible con la API de S3) — R2 solo necesita que le pasemos
// su propio endpoint. Sin S3_ENDPOINT configurado, el SDK asume AWS S3.
const REGION = process.env.S3_REGION || "auto";
const BUCKET = process.env.S3_BUCKET || "";
const ENDPOINT = process.env.S3_ENDPOINT || undefined; // solo para R2 u otros compatibles
const ACCESS_KEY_ID = process.env.S3_ACCESS_KEY_ID || "";
const SECRET_ACCESS_KEY = process.env.S3_SECRET_ACCESS_KEY || "";
// La URL pública desde donde se van a servir las imágenes. Para R2 con
// un dominio propio conectado, o para un bucket de S3 detrás de
// CloudFront, esta es esa URL. Sin configurar, se intenta armar una por
// defecto (funciona para S3 estándar, no para R2 — R2 SIEMPRE necesita
// esta variable configurada explícitamente).
const PUBLIC_URL_BASE = process.env.S3_PUBLIC_URL_BASE || "";

export function isS3Configured(): boolean {
  return Boolean(BUCKET && ACCESS_KEY_ID && SECRET_ACCESS_KEY);
}

let cachedClient: S3Client | null = null;
function getClient(): S3Client {
  if (cachedClient) return cachedClient;
  cachedClient = new S3Client({
    region: REGION,
    endpoint: ENDPOINT,
    // R2 requiere "path-style" en vez del "virtual-hosted-style" que usa
    // S3 por defecto — forceStyle solo aplica cuando hay endpoint custom.
    forcePathStyle: Boolean(ENDPOINT),
    credentials: { accessKeyId: ACCESS_KEY_ID, secretAccessKey: SECRET_ACCESS_KEY },
  });
  return cachedClient;
}

export function publicUrlFor(key: string): string {
  if (PUBLIC_URL_BASE) return `${PUBLIC_URL_BASE.replace(/\/$/, "")}/${key}`;
  // Fallback razonable solo para AWS S3 estándar (no funciona para R2).
  return `https://${BUCKET}.s3.${REGION}.amazonaws.com/${key}`;
}

/**
 * Genera una URL firmada de subida (PUT) válida por poco tiempo, para
 * que el navegador suba el archivo directo a S3/R2 sin que pase por
 * nuestro servidor — más rápido y no consume ancho de banda de Railway.
 */
export async function createPresignedUpload(params: {
  tenantId: string;
  fileName: string;
  fileType: string;
}): Promise<{ uploadUrl: string; publicUrl: string; key: string }> {
  const ext = params.fileName.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const key = `${params.tenantId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: params.fileType,
  });

  const uploadUrl = await getSignedUrl(getClient(), command, { expiresIn: 300 }); // 5 min

  return { uploadUrl, publicUrl: publicUrlFor(key), key };
}

/** URL firmada de subida para un reel (video), bajo `<tenantId>/reels/`. */
export async function createPresignedReelUpload(params: {
  tenantId: string;
  fileName: string;
  fileType: string;
}): Promise<{ uploadUrl: string; publicUrl: string; key: string }> {
  const ext = params.fileName.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
  const key = `${params.tenantId}/reels/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const command = new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: params.fileType });
  const uploadUrl = await getSignedUrl(getClient(), command, { expiresIn: 900 }); // 15 min: un video tarda más que una foto
  return { uploadUrl, publicUrl: publicUrlFor(key), key };
}

/**
 * Devuelve el key del bucket si la URL pública es de ESTE bucket y está
 * bajo el prefijo dado (ej. `<tenantId>/`) — sirve para no aceptar
 * URLs ajenas ni de otro negocio.
 */
export function keyFromPublicUrl(url: string, requiredPrefix: string): string | null {
  const base = publicUrlFor("");
  if (!url.startsWith(base)) return null;
  const key = decodeURIComponent(url.slice(base.length));
  return key.startsWith(requiredPrefix) && !key.includes("..") ? key : null;
}

export async function headObject(key: string): Promise<{ size: number; contentType: string | undefined } | null> {
  try {
    const res = await getClient().send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
    return { size: res.ContentLength ?? 0, contentType: res.ContentType };
  } catch {
    return null;
  }
}

/** Lee un rango de bytes de un objeto (para inspeccionar la cabecera de un video sin bajarlo entero). */
export async function getObjectRange(key: string, range: string): Promise<Buffer | null> {
  try {
    const res = await getClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: key, Range: range }));
    const bytes = await res.Body?.transformToByteArray();
    return bytes ? Buffer.from(bytes) : null;
  } catch {
    return null;
  }
}

/** Descarga un objeto a un archivo local, sin cargarlo entero en memoria. */
export async function downloadObjectToFile(key: string, filePath: string): Promise<void> {
  const res = await getClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  if (!res.Body) throw new Error("El objeto llegó vacío");
  await pipeline(res.Body as Readable, createWriteStream(filePath));
}

/** Sube desde el servidor un archivo que no va a cambiar nunca (nombre único), con caché larga. */
export async function uploadImmutableFile(key: string, filePath: string, contentType: string): Promise<void> {
  await getClient().send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: await readFile(filePath),
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    })
  );
}

export async function deleteObject(key: string): Promise<void> {
  try {
    await getClient().send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
  } catch (err) {
    console.error("No se pudo borrar el objeto de S3/R2:", key, err);
  }
}
