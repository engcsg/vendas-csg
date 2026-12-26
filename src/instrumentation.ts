/** Agendador interno: um tique por minuto dispara os fluxos com gatilho cron. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.DISABLE_SCHEDULER === "1") return;
  const g = globalThis as typeof globalThis & { __vendasScheduler?: NodeJS.Timeout };
  if (g.__vendasScheduler) return;
  const { runDueCronWorkflows } = await import("./lib/workflows/engine");
  // Tarefas que estavam em andamento quando o servidor caiu não voltam sozinhas: libera o que ficou preso.
  const { db } = await import("./lib/db");
  db().prepare("UPDATE agent_sessions SET status = 'idle' WHERE status = 'running'").run();
  db()
    .prepare("UPDATE listings SET status = 'error', last_error = 'O servidor reiniciou durante esta etapa. Tente de novo.' WHERE status IN ('reviewing', 'publishing')")
    .run();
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
