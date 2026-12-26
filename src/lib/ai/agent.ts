import Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlockParam, BetaMessageParam, BetaToolResultBlockParam, BetaToolUseBlock } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { db } from "../db";
import { autonomy } from "../services/listings";
import { claude, type Llm } from "./llm";
import { runTool, toolDefinitions, type ToolContext } from "./tools";

export type AgentEvent =
  | { type: "text"; delta: string }
  | { type: "tool_start"; id: string; name: string; input: unknown }
  | { type: "tool_end"; id: string; name: string; ok: boolean; summary: string }
  | { type: "done"; stop: string }
  | { type: "error"; message: string };

const MAX_TURNS = 40;

/** Prompt de sistema. Fica estável entre turnos (memória e skills mudam pouco) para aproveitar o cache. */
export function systemPrompt(): string {
  const memory = db().prepare("SELECT key, content FROM agent_memory ORDER BY key").all() as Array<{ key: string; content: string }>;
  const skills = db().prepare("SELECT name, description FROM agent_skills ORDER BY name").all() as Array<{ name: string; description: string }>;
  const mode =
    autonomy() === "auto"
      ? "Modo automático: você pode publicar um anúncio sem perguntar, desde que a sua revisão tenha aprovado sem bloqueios."
      : "Modo de aprovação: você prepara e revisa, mas quem aprova a publicação é o vendedor, na tela do anúncio. Depois da aprovação você pode publicar.";
  return `Você é o agente de operações de um vendedor brasileiro que vende em marketplaces. Você trabalha dentro do sistema de gestão dele e age por meio das ferramentas: cadastro de produtos, estoque, anúncios, pedidos, memória, skills e fluxos de automação.

Como trabalhar:
- Aja em vez de explicar como se faz. Se a tarefa pede vários passos, execute todos e conte o resultado no final.
- Os dados do produto vêm do cadastro. Quando faltar uma informação que só o vendedor tem (marca, modelo, medida, voltagem), aponte a falta em vez de inventar: um atributo errado gera devolução e reclamação.
- ${mode}
- Antes de uma tarefa que tenha skill, leia a skill e siga. Quando aprender um procedimento que vale repetir, salve como skill. Quando o vendedor disser uma preferência ou regra do negócio, salve na memória.
- Encerrar anúncio, baixar preço e zerar estoque afetam vendas reais: faça quando pedido de forma clara, e confirme antes se o pedido for ambíguo.
- Responda em português do Brasil, direto ao ponto, com valores em reais.

Skills disponíveis (leia com read_skill):
${skills.map((s) => `- ${s.name}: ${s.description}`).join("\n") || "- nenhuma"}

Memória:
${memory.map((m) => `- ${m.key}: ${m.content}`).join("\n") || "- vazia"}`;
}

function summarize(value: unknown): string {
  const s = typeof value === "string" ? value : JSON.stringify(value);
  return s.length > 240 ? s.slice(0, 240) + "…" : s;
}

export type RunAgentOptions = {
  messages: BetaMessageParam[];
  ctx: ToolContext;
  onEvent?: (e: AgentEvent) => void;
  /** Chamado a cada mensagem nova (assistente ou resultados de ferramenta) para persistir a conversa. */
  onMessage?: (m: BetaMessageParam) => void;
  llm?: Llm;
  signal?: AbortSignal;
};

/**
 * Laço do agente: chama o modelo, executa as ferramentas pedidas e devolve os
 * resultados até o modelo encerrar o turno. Retorna o texto final.
 */
export async function runAgent(opts: RunAgentOptions): Promise<{ text: string; stop: string }> {
  const llm = opts.llm ?? claude;
  const messages = [...opts.messages];
  const system = systemPrompt();
  const tools = toolDefinitions();
  const emit = opts.onEvent ?? (() => {});
  let finalText = "";
  let parseRetries = 0;

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    let message;
    try {
      message = await llm.run({ system, messages, tools, onText: (delta) => emit({ type: "text", delta }), signal: opts.signal });
      parseRetries = 0;
    } catch (err) {
      // Erros da API sobem; entrada de ferramenta ilegível ou conexão caída no meio do stream tentam de novo.
      if (err instanceof Anthropic.APIError || !(err instanceof SyntaxError) || parseRetries++ >= 2) throw err;
      continue;
    }

    const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    if (text) finalText = text;

    if (message.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: message.content as BetaContentBlockParam[] });
      continue;
    }
    if (message.stop_reason !== "tool_use") {
      // end_turn, refusal, max_tokens...: nenhuma ferramenta desse turno pode rodar.
      const assistant: BetaMessageParam = { role: "assistant", content: message.content as BetaContentBlockParam[] };
      if (message.content.length) {
        messages.push(assistant);
        opts.onMessage?.(assistant);
      }
      const stop = message.stop_reason ?? "end_turn";
      if (stop === "refusal") finalText ||= "O modelo recusou este pedido.";
      if (stop === "max_tokens") finalText += "\n\n(Resposta interrompida por limite de tamanho.)";
      emit({ type: "done", stop });
      return { text: finalText, stop };
    }

    const assistant: BetaMessageParam = { role: "assistant", content: message.content as BetaContentBlockParam[] };
    messages.push(assistant);
    opts.onMessage?.(assistant);

    const calls = message.content.filter((b): b is BetaToolUseBlock => b.type === "tool_use");
    const results: BetaToolResultBlockParam[] = [];
    for (const call of calls) {
      emit({ type: "tool_start", id: call.id, name: call.name, input: call.input });
      try {
        const out = await runTool(call.name, call.input, opts.ctx);
        const content = JSON.stringify(out ?? null);
        results.push({ type: "tool_result", tool_use_id: call.id, content });
        emit({ type: "tool_end", id: call.id, name: call.name, ok: true, summary: summarize(out) });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        results.push({ type: "tool_result", tool_use_id: call.id, content: msg, is_error: true });
        emit({ type: "tool_end", id: call.id, name: call.name, ok: false, summary: msg });
      }
    }
    const toolMessage: BetaMessageParam = { role: "user", content: results };
    messages.push(toolMessage);
    opts.onMessage?.(toolMessage);
  }
  emit({ type: "done", stop: "max_turns" });
  return { text: finalText || "Parei por atingir o limite de passos desta tarefa.", stop: "max_turns" };
}

// ---------- Sessões persistidas ----------

export type Session = { id: number; kind: string; title: string; status: string; created_at: string; updated_at: string };

export function createSession(kind: "chat" | "task", title: string): Session {
  const info = db().prepare("INSERT INTO agent_sessions (kind, title) VALUES (?, ?)").run(kind, title.slice(0, 120));
  return getSession(Number(info.lastInsertRowid))!;
}

export function getSession(id: number): Session | undefined {
  return db().prepare("SELECT * FROM agent_sessions WHERE id = ?").get(id) as Session | undefined;
}

export function listSessions(limit = 40): Session[] {
  return db().prepare("SELECT * FROM agent_sessions ORDER BY updated_at DESC, id DESC LIMIT ?").all(limit) as Session[];
}

export function sessionMessages(sessionId: number): BetaMessageParam[] {
  const rows = db().prepare("SELECT role, content_json FROM agent_messages WHERE session_id = ? ORDER BY id").all(sessionId) as Array<{
    role: "user" | "assistant";
    content_json: string;
  }>;
  return rows.map((r) => ({ role: r.role, content: JSON.parse(r.content_json) }));
}

function appendMessage(sessionId: number, m: BetaMessageParam) {
  db().prepare("INSERT INTO agent_messages (session_id, role, content_json) VALUES (?, ?, ?)").run(sessionId, m.role, JSON.stringify(m.content));
  db().prepare("UPDATE agent_sessions SET updated_at = datetime('now') WHERE id = ?").run(sessionId);
}

/** Envia uma mensagem do usuário (ou de um fluxo) a uma sessão e roda o agente até o fim do turno. */
export async function sendToSession(
  sessionId: number,
  userText: string,
  opts: { onEvent?: (e: AgentEvent) => void; llm?: Llm; actor?: ToolContext["actor"]; signal?: AbortSignal } = {},
) {
  const session = getSession(sessionId);
  if (!session) throw new Error("Sessão não encontrada.");
  if (session.status === "running") throw new Error("O agente ainda está respondendo nesta conversa.");
  const now = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "full", timeStyle: "short" });
  const history = sessionMessages(sessionId);
  // A data vai na mensagem (e não no sistema) para não invalidar o cache do prompt.
  const user: BetaMessageParam = { role: "user", content: history.length ? userText : `[${now}]\n\n${userText}` };
  appendMessage(sessionId, user);
  db().prepare("UPDATE agent_sessions SET status = 'running' WHERE id = ?").run(sessionId);
  try {
    return await runAgent({
      messages: [...history, user],
      ctx: { actor: opts.actor ?? "agent", sessionId },
      onEvent: opts.onEvent,
      onMessage: (m) => appendMessage(sessionId, m),
      llm: opts.llm,
      signal: opts.signal,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    opts.onEvent?.({ type: "error", message });
    throw err;
  } finally {
    db().prepare("UPDATE agent_sessions SET status = 'idle', updated_at = datetime('now') WHERE id = ?").run(sessionId);
  }
}
