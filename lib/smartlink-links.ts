import { isWebAddress } from "@/lib/web-address";

// Qué acepta cada tipo de enlace del Smartlink y a dónde lleva al tocarlo.
// Lo usan el panel (para avisar antes de guardar), la API y la redirección.

export type LinkProblem = "address" | "phone";

const onlyDigits = (value: string) => value.replace(/\D/g, "");

// "Enlace personalizado" también puede abrir el correo, el teléfono o un SMS.
const isAppLink = (value: string) => /^(mailto|tel|sms):\S/i.test(value);

export function linkProblem(type: string, value: string): LinkProblem | null {
  const text = value.trim();
  if (type === "VCARD") return null;
  if (type === "WHATSAPP") return onlyDigits(text).length >= 7 ? null : "phone";
  if (type === "PHONE") return onlyDigits(text).length >= 3 ? null : "phone";
  if (isWebAddress(text)) return null;
  if (type === "CUSTOM" && isAppLink(text)) return null;
  return "address";
}

// Respuesta de la API cuando el valor no sirve; "code" se traduce en el panel.
export function invalidLink(problem: LinkProblem) {
  return problem === "phone"
    ? { error: "El número no es válido", code: "invalidLinkPhone" }
    : { error: "La dirección debe ser una página web completa (https://…)", code: "invalidLinkAddress" };
}

// Dirección a la que se envía a quien toca el botón; null si no lleva a nada.
export function linkDestination(type: string, value: string | null): string | null {
  const text = (value ?? "").trim();
  if (type === "WHATSAPP") return onlyDigits(text) ? `https://wa.me/${onlyDigits(text)}` : null;
  if (type === "PHONE") return onlyDigits(text) ? `tel:${text.replace(/\s+/g, "")}` : null;

  // Enlaces guardados sin "https://", como "facebook.com/mipagina".
  const bareDomain = /^[^\s/:?#@]+\.[a-z]{2,}(:\d+)?([/?#]|$)/i.test(text);
  const address = bareDomain ? `https://${text}` : text;
  if (/^(javascript|data|vbscript|file):/i.test(address)) return null;
  try {
    return new URL(address).toString();
  } catch {
    return null;
  }
}
