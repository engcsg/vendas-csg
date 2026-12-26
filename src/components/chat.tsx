"use client";

import { ArrowUp, Check, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TOOL_LABELS } from "@/lib/ai/labels";

export type ChatItem = { kind: "user"; text: string } | { kind: "assistant"; text: string } | { kind: "tool"; name: string; ok: boolean | null; detail?: string } | { kind: "error"; text: string };

const SUGGESTIONS = [
  "Como foram as vendas dos últimos 7 dias?",
  "Quais produtos estão com estoque baixo?",
  "Crie um fluxo que me avisa quando entrar um pedido acima de R$ 500.",
  "Revise os anúncios em rascunho e diga o que falta em cada um.",
];

export function Chat({ sessionId, initial, running, aiReady }: { sessionId: number | null; initial: ChatItem[]; running: boolean; aiReady: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<ChatItem[]>(initial);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sid, setSid] = useState(sessionId);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [items]);

  // Tarefa em segundo plano (revisão de anúncio): acompanha recarregando os dados.
  useEffect(() => {
    if (!running || busy) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [running, busy, router]);
  useEffect(() => {
    if (!busy) setItems(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setInput("");
    setBusy(true);
    setItems((it) => [...it, { kind: "user", text: message }]);
    let newSid = sid;
    try {
      const res = await fetch("/api/agent/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId: sid, message }) });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? "Falha ao falar com o agente.");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line) continue;
          const e = JSON.parse(line);
          if (e.type === "session") {
            newSid = e.id;
            setSid(e.id);
          } else if (e.type === "text") {
            setItems((it) => {
              const last = it[it.length - 1];
              return last?.kind === "assistant" ? [...it.slice(0, -1), { kind: "assistant", text: last.text + e.delta }] : [...it, { kind: "assistant", text: e.delta }];
            });
          } else if (e.type === "tool_start") {
            setItems((it) => [...it, { kind: "tool", name: e.name, ok: null }]);
          } else if (e.type === "tool_end") {
            setItems((it) => {
              const i = it.findLastIndex((x) => x.kind === "tool" && x.name === e.name && x.ok === null);
              if (i < 0) return it;
              const copy = [...it];
              copy[i] = { kind: "tool", name: e.name, ok: e.ok, detail: e.ok ? undefined : e.summary };
              return copy;
            });
          } else if (e.type === "error") {
            setItems((it) => [...it, { kind: "error", text: e.message }]);
          }
        }
      }
    } catch (err) {
      setItems((it) => [...it, { kind: "error", text: err instanceof Error ? err.message : "Falha inesperada." }]);
    } finally {
      setBusy(false);
      if (newSid && newSid !== sessionId) router.replace(`/agente?s=${newSid}`);
      else router.refresh();
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-5">
        {items.length === 0 ? (
          <div className="mx-auto mt-10 max-w-xl">
            <h2 className="text-lg font-semibold tracking-tight">O que você precisa?</h2>
            <p className="mt-1 mb-5 text-muted">O agente cadastra produtos, monta e revisa anúncios, publica, acompanha vendas e cria fluxos de automação.</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="cursor-pointer rounded-xl border border-line bg-surface p-3 text-left text-[13px] hover:border-ink disabled:opacity-50" disabled={!aiReady} onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-2xl flex-col gap-3">
            {items.map((it, i) =>
              it.kind === "user" ? (
                <div key={i} className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-ink px-4 py-2.5 whitespace-pre-wrap text-white">
                  {it.text}
                </div>
              ) : it.kind === "assistant" ? (
                <div key={i} className="leading-relaxed whitespace-pre-wrap">
                  {it.text}
                </div>
              ) : it.kind === "tool" ? (
                <div key={i} className="flex items-start gap-2 text-xs text-muted">
                  <span className={`mt-px flex size-4 shrink-0 items-center justify-center rounded-full ${it.ok === null ? "animate-pulse bg-ai-soft" : it.ok ? "bg-ai-soft text-ai" : "bg-bad-soft text-bad"}`}>
                    {it.ok === true && <Check size={10} strokeWidth={3} />}
                    {it.ok === false && <X size={10} strokeWidth={3} />}
                  </span>
                  <span>
                    {TOOL_LABELS[it.name] ?? it.name}
                    {it.detail && <span className="block text-bad">{it.detail}</span>}
                  </span>
                </div>
              ) : (
                <div key={i} className="rounded-xl bg-bad-soft px-4 py-2.5 text-bad">
                  {it.text}
                </div>
              ),
            )}
            {(busy || running) && items[items.length - 1]?.kind !== "assistant" && <div className="text-xs text-ai">O agente está trabalhando…</div>}
            <div ref={end} />
          </div>
        )}
      </div>
      <form
        className="border-t border-line p-4"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <div className="mx-auto flex max-w-2xl items-end gap-2 rounded-2xl border border-line bg-surface p-2 focus-within:border-ink">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={Math.min(6, Math.max(1, input.split("\n").length))}
            placeholder={aiReady ? "Peça algo ao agente" : "Configure ANTHROPIC_API_KEY no servidor para usar o agente"}
            disabled={!aiReady || running}
            className="max-h-40 flex-1 resize-none bg-transparent px-2 py-1.5 outline-none placeholder:text-faint"
          />
          <button className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-ink text-white disabled:opacity-30" disabled={busy || running || !input.trim() || !aiReady} aria-label="Enviar">
            <ArrowUp size={16} />
          </button>
        </div>
      </form>
    </div>
  );
}
