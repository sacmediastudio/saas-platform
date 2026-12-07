import { sendRewardReminders } from "./loyalty-reward";

const HOUR = 60 * 60_000;

/**
 * Revisa cada seis horas los premios por vencer. Cada recordatorio se marca en
 * la base, así que reiniciar el servidor no repite correos.
 */
export function startRewardReminders() {
  const run = () => sendRewardReminders().catch((err) => console.error("No se pudieron enviar los recordatorios de premios:", err));
  setTimeout(run, 60_000).unref();
  setInterval(run, 6 * HOUR).unref();
}
