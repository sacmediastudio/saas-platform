// Next lo ejecuta una vez al arrancar el servidor.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startRewardReminders } = await import("./lib/reward-reminders");
    startRewardReminders();
  }
}
