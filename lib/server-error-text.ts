// Texto de un error del servidor en el idioma del panel. El servidor manda un
// "code" y acá se busca en t.serverErrors (lib/i18n-dashboard.ts). Si no hay
// código conocido se usa el mensaje general de la pantalla.
export async function serverErrorText(res: Response, texts: Record<string, string>, fallback: string) {
  try {
    const body = await res.json();
    const text = typeof body.code === "string" ? texts[body.code] : undefined;
    if (text) return text.replace("{seconds}", String(body.seconds ?? ""));
  } catch {
    // sin cuerpo JSON legible
  }
  return fallback;
}
