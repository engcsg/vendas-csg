import { createSession, getSession, sendToSession, type AgentEvent } from "@/lib/ai/agent";

export const maxDuration = 900;

/** Conversa com o agente. A resposta é um stream NDJSON: um evento por linha. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { sessionId?: number; message?: string } | null;
  const message = body?.message?.trim();
  if (!message) return Response.json({ error: "Mensagem vazia." }, { status: 400 });
  const session = body?.sessionId ? getSession(body.sessionId) : createSession("chat", message);
  if (!session) return Response.json({ error: "Conversa não encontrada." }, { status: 404 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let open = true;
      const send = (e: AgentEvent | { type: "session"; id: number }) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          open = false;
        }
      };
      send({ type: "session", id: session.id });
      try {
        // Se o navegador fechar, o agente termina o turno mesmo assim e a conversa fica salva.
        await sendToSession(session.id, message, { onEvent: send });
      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : "Falha inesperada." });
      }
      if (open) controller.close();
    },
    cancel() {},
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
