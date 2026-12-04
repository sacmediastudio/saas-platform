// ¿Es la dirección de una página web? z.url() por sí solo también deja pasar
// "javascript:" o "data:", que no deben terminar en un enlace público.
export function isWebAddress(value: string) {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}
