// Envío de notificaciones push a la app de Zertoo Eats a través del
// servicio de Expo (https://docs.expo.dev/push-notifications/sending-notifications/).
// No necesita credenciales aquí; si algún día se activa la "seguridad
// reforzada" en Expo, basta con definir EXPO_ACCESS_TOKEN.

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const BATCH = 100;

export const EXPO_TOKEN_RE = /^Expo(nent)?PushToken\[[^\]\s]{1,200}\]$/;

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

/**
 * Devuelve los tokens que Expo aceptó y los que ya no existen (la persona
 * desinstaló la app o quitó el permiso). Nunca lanza: lo que no salió
 * queda fuera de `accepted`.
 */
export async function sendExpoPush(messages: PushMessage[]): Promise<{ accepted: Set<string>; gone: string[] }> {
  const accepted = new Set<string>();
  const gone: string[] = [];

  for (let i = 0; i < messages.length; i += BATCH) {
    const batch = messages.slice(i, i + BATCH);
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(process.env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify(batch.map((m) => ({ ...m, sound: "default" }))),
      });
      if (!res.ok) {
        console.error("Expo Push rechazó el envío:", res.status, await res.text().catch(() => ""));
        continue;
      }
      const body = await res.json();
      const tickets: { status: string; message?: string; details?: { error?: string } }[] = body.data ?? [];
      tickets.forEach((ticket, index) => {
        const to = batch[index]?.to;
        if (!to) return;
        if (ticket.status === "ok") accepted.add(to);
        else if (ticket.details?.error === "DeviceNotRegistered") gone.push(to);
        else console.error("Expo Push no aceptó un aviso:", ticket.details?.error, ticket.message);
      });
    } catch (err) {
      console.error("No se pudo contactar a Expo Push:", err);
    }
  }

  return { accepted, gone };
}
