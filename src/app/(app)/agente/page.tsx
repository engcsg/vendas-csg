import type { BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import Link from "next/link";
import { deleteMemoryAction } from "@/app/actions";
import { Chat, type ChatItem } from "@/components/chat";
import { ActionButton } from "@/components/client";
import { getSession, listSessions, sessionMessages } from "@/lib/ai/agent";
import { config } from "@/lib/config";
import { db } from "@/lib/db";

function toItems(messages: BetaMessageParam[]): ChatItem[] {
  const items: ChatItem[] = [];
  const results = new Map<string, { ok: boolean; detail?: string }>();
  for (const m of messages) {
    if (m.role === "user" && Array.isArray(m.content)) {
      for (const b of m.content) {
        if (b.type === "tool_result") results.set(b.tool_use_id, { ok: !b.is_error, detail: b.is_error && typeof b.content === "string" ? b.content : undefined });
      }
    }
  }
  for (const m of messages) {
    if (typeof m.content === "string") {
      if (m.role === "user") items.push({ kind: "user", text: m.content.replace(/^\[[^\]]+\]\n\n/, "") });
      continue;
    }
    for (const b of m.content ?? []) {
      if (b.type === "text" && m.role === "assistant" && b.text.trim()) items.push({ kind: "assistant", text: b.text });
      if (b.type === "tool_use") {
        const r = results.get(b.id);
        items.push({ kind: "tool", name: b.name, ok: r ? r.ok : null, detail: r?.detail });
      }
    }
  }
  return items;
}

export default async function AgentePage({ searchParams }: PageProps<"/agente">) {
  const sp = await searchParams;
  const view = sp.ver === "memoria" ? "memoria" : "conversa";
  const session = typeof sp.s === "string" ? getSession(Number(sp.s)) : undefined;
  const sessions = listSessions();
  const memory = db().prepare("SELECT key, content, updated_at FROM agent_memory ORDER BY key").all() as Array<{ key: string; content: string }>;
  const skills = db().prepare("SELECT name, description, content FROM agent_skills ORDER BY name").all() as Array<{ name: string; description: string; content: string }>;

  return (
    <div className="card flex h-[calc(100dvh-6.5rem)] flex-col overflow-hidden lg:-my-2 lg:h-[calc(100vh-2.5rem)] lg:flex-row">
      <aside className="flex max-h-40 w-full shrink-0 flex-col border-b border-line bg-paper/50 lg:max-h-none lg:w-60 lg:border-r lg:border-b-0">
        <div className="p-3">
          <Link href="/agente" className="btn btn-ai w-full">
            Nova conversa
          </Link>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {sessions.map((s) => (
            <Link
              key={s.id}
              href={`/agente?s=${s.id}`}
              className={`mb-0.5 block rounded-lg px-2.5 py-2 text-[13px] ${session?.id === s.id && view === "conversa" ? "bg-surface shadow-[0_0_0_1px_var(--color-line)]" : "hover:bg-wash"}`}
            >
              <span className="block truncate">{s.title || "Conversa"}</span>
              <span className="text-[11px] text-faint">
                {s.kind === "task" ? "Tarefa" : "Conversa"}
                {s.status === "running" && <span className="text-ai"> · em andamento</span>}
              </span>
            </Link>
          ))}
          {sessions.length === 0 && <p className="px-2.5 py-2 text-xs text-faint">Nenhuma conversa ainda.</p>}
        </nav>
        <Link href="/agente?ver=memoria" className={`border-t border-line px-4 py-3 text-[13px] font-medium ${view === "memoria" ? "text-ink" : "text-muted hover:text-ink"}`}>
          Memória e skills
        </Link>
      </aside>

      {view === "memoria" ? (
        <div className="min-w-0 flex-1 overflow-y-auto p-4 lg:p-6">
          <h1 className="text-lg font-semibold tracking-tight">Memória</h1>
          <p className="mt-0.5 mb-4 text-muted">O que o agente guardou sobre o seu negócio. Vale em todas as conversas e tarefas.</p>
          {memory.length === 0 && <p className="mb-6 text-muted">Vazia. Diga algo como “sempre use frete grátis acima de R$ 79” e ele guarda.</p>}
          <ul className="mb-8 flex flex-col gap-2">
            {memory.map((m) => (
              <li key={m.key} className="flex items-start justify-between gap-4 rounded-lg border border-line p-3">
                <div>
                  <p className="font-mono text-xs text-muted">{m.key}</p>
                  <p className="whitespace-pre-wrap">{m.content}</p>
                </div>
                <ActionButton action={deleteMemoryAction.bind(null, m.key)} className="btn btn-sm btn-danger" confirm="Apagar esta memória?">
                  Apagar
                </ActionButton>
              </li>
            ))}
          </ul>
          <h2 className="text-lg font-semibold tracking-tight">Skills</h2>
          <p className="mt-0.5 mb-4 text-muted">Procedimentos que o agente segue. Ele cria e atualiza skills conforme aprende; você também pode pedir na conversa.</p>
          <div className="flex flex-col gap-2">
            {skills.map((s) => (
              <details key={s.name} className="rounded-lg border border-line p-3">
                <summary className="cursor-pointer">
                  <span className="font-mono text-xs">{s.name}</span>
                  <span className="ml-2 text-muted">{s.description}</span>
                </summary>
                <pre className="mt-3 font-sans leading-relaxed whitespace-pre-wrap text-muted">{s.content}</pre>
              </details>
            ))}
          </div>
        </div>
      ) : (
        <Chat key={session?.id ?? "nova"} sessionId={session?.id ?? null} initial={session ? toItems(sessionMessages(session.id)) : []} running={session?.status === "running"} aiReady={config.hasAiKey} />
      )}
    </div>
  );
}
