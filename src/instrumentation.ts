/** Agendador interno: um tique por minuto dispara os fluxos com gatilho cron. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.DISABLE_SCHEDULER === "1") return;
  const g = globalThis as typeof globalThis & { __vendasScheduler?: NodeJS.Timeout };
  if (g.__vendasScheduler) return;
  const { runDueCronWorkflows } = await import("./lib/workflows/engine");
  let running = false;
  g.__vendasScheduler = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runDueCronWorkflows();
    } catch (err) {
      console.error("[agendador]", err);
    } finally {
      running = false;
    }
  }, 60_000);
  g.__vendasScheduler.unref?.();
}
