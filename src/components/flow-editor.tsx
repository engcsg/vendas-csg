"use client";

import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Bell, Bot, Clock, GitBranch, Play, Wrench, Zap } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { deleteWorkflowAction, runWorkflowAction, saveWorkflowAction } from "@/app/actions";
import { CONDITION_OPS, NODE_TYPES, type FlowGraph, type NodeType, type RunLogEntry } from "@/lib/workflows/types";
import { ActionButton } from "./client";

type Data = { label: string; nodeType: NodeType; config: Record<string, unknown> };
type FNode = Node<Data>;

const ICON: Record<NodeType, typeof Play> = {
  "trigger.manual": Play,
  "trigger.cron": Clock,
  "trigger.event": Zap,
  "action.tool": Wrench,
  "action.agent": Bot,
  "action.notify": Bell,
  "logic.condition": GitBranch,
};

const KIND_STYLE = {
  trigger: "bg-warn-soft text-warn",
  action: "bg-accent-soft text-accent",
  logic: "bg-wash text-ink",
} as const;

function summary(d: Data): string {
  const c = d.config;
  switch (d.nodeType) {
    case "trigger.cron":
      return String(c.cron ?? "");
    case "trigger.event":
      return String(c.event ?? "");
    case "action.tool":
      return String(c.tool ?? "Escolha a ferramenta");
    case "action.agent":
      return String(c.prompt ?? "Descreva a tarefa");
    case "action.notify":
      return String(c.title ?? "");
    case "logic.condition":
      return `${c.left ?? "?"} ${c.op ?? "=="} ${c.right ?? ""}`;
    default:
      return "Ao clicar em executar";
  }
}

function FlowNodeCard({ data, selected }: NodeProps<FNode>) {
  const meta = NODE_TYPES[data.nodeType];
  const Icon = ICON[data.nodeType];
  const isAgent = data.nodeType === "action.agent";
  return (
    <div className={`w-56 rounded-xl border bg-surface px-3 py-2.5 shadow-sm ${selected ? "border-ink" : "border-line"}`}>
      {meta.kind !== "trigger" && <Handle type="target" position={Position.Left} className="!size-2.5 !border-2 !border-surface !bg-faint" />}
      <div className="flex items-center gap-2">
        <span className={`flex size-6 shrink-0 items-center justify-center rounded-md ${isAgent ? "bg-ai-soft text-ai" : KIND_STYLE[meta.kind]}`}>
          <Icon size={13} />
        </span>
        <span className="truncate text-[13px] font-medium">{data.label}</span>
      </div>
      <p className="mt-1 truncate text-xs text-muted">{summary(data)}</p>
      {data.nodeType === "logic.condition" ? (
        <>
          <Handle id="true" type="source" position={Position.Right} style={{ top: "35%" }} className="!size-2.5 !border-2 !border-surface !bg-accent" />
          <Handle id="false" type="source" position={Position.Right} style={{ top: "75%" }} className="!size-2.5 !border-2 !border-surface !bg-bad" />
          <span className="absolute top-[22%] -right-9 text-[10px] text-accent">sim</span>
          <span className="absolute top-[62%] -right-9 text-[10px] text-bad">não</span>
        </>
      ) : (
        <Handle type="source" position={Position.Right} className="!size-2.5 !border-2 !border-surface !bg-faint" />
      )}
    </div>
  );
}

const nodeTypes = { flow: FlowNodeCard };

function toFlow(graph: FlowGraph): { nodes: FNode[]; edges: Edge[] } {
  return {
    nodes: graph.nodes.map((n) => ({ id: n.id, type: "flow", position: n.position, data: { label: n.label, nodeType: n.type, config: n.config } })),
    edges: graph.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? undefined })),
  };
}

function toGraph(nodes: FNode[], edges: Edge[]): FlowGraph {
  return {
    nodes: nodes.map((n) => ({ id: n.id, type: n.data.nodeType, label: n.data.label, position: { x: Math.round(n.position.x), y: Math.round(n.position.y) }, config: n.data.config })),
    edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null })),
  };
}

type Props = {
  workflow: { id: number; name: string; description: string; enabled: boolean; graph: FlowGraph };
  tools: Array<{ name: string; description: string }>;
  events: Array<{ id: string; label: string }>;
  runs: Array<{ id: number; status: string; trigger: string; error: string; started_at: string; log: RunLogEntry[] }>;
};

export function FlowEditor({ workflow, tools, events, runs }: Props) {
  const initial = useMemo(() => toFlow(workflow.graph), [workflow.graph]);
  const [nodes, setNodes, onNodesChange] = useNodesState<FNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initial.edges);
  const [name, setName] = useState(workflow.name);
  const [description, setDescription] = useState(workflow.description);
  const [enabled, setEnabled] = useState(workflow.enabled);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openRun, setOpenRun] = useState<number | null>(null);
  const selected = nodes.find((n) => n.id === selectedId);

  const onConnect = useCallback((c: Connection) => setEdges((eds) => addEdge({ ...c, id: `e-${c.source}-${c.sourceHandle ?? "o"}-${c.target}` }, eds)), [setEdges]);

  const patch = (id: string, change: Partial<Data>) => setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...change } } : n)));
  const patchConfig = (id: string, key: string, value: unknown) =>
    setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, config: { ...n.data.config, [key]: value } } } : n)));

  const hasTrigger = nodes.some((n) => n.data.nodeType.startsWith("trigger."));

  function addNode(type: NodeType) {
    const base = type.split(".")[1];
    let n = nodes.length + 1;
    while (nodes.some((x) => x.id === `${base}-${n}`)) n++;
    const id = `${base}-${n}`;
    const maxX = Math.max(0, ...nodes.map((n) => n.position.x));
    const defaults: Record<string, Record<string, unknown>> = {
      "trigger.cron": { cron: "0 8 * * *" },
      "trigger.event": { event: events[0]?.id },
      "action.tool": { tool: "", input: {} },
      "action.agent": { prompt: "" },
      "action.notify": { title: "", message: "" },
      "logic.condition": { left: "", op: "==", right: "" },
    };
    setNodes((ns) => [...ns, { id, type: "flow", position: { x: nodes.length ? maxX + 300 : 80, y: 120 }, data: { label: NODE_TYPES[type].name, nodeType: type, config: defaults[type] ?? {} } }]);
    setSelectedId(id);
  }

  function removeSelected() {
    if (!selected) return;
    setNodes((ns) => ns.filter((n) => n.id !== selected.id));
    setEdges((es) => es.filter((e) => e.source !== selected.id && e.target !== selected.id));
    setSelectedId(null);
  }

  const save = () => saveWorkflowAction({ id: workflow.id, name, description, enabled, graph: toGraph(nodes, edges) });

  return (
    <div className="flex flex-col lg:h-[calc(100vh-3.5rem)]">
      <header className="mb-4 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <Link href="/fluxos" className="mb-1 inline-block text-xs text-muted hover:text-ink">
            ← Fluxos
          </Link>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome do fluxo" className="block w-full bg-transparent text-[22px] font-semibold tracking-tight outline-none" />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            aria-label="Descrição"
            placeholder="Descreva o que este fluxo faz"
            className="mt-0.5 block w-full bg-transparent text-muted outline-none placeholder:text-faint"
          />
        </div>
        <label className="mt-6 flex cursor-pointer items-center gap-2 text-[13px]">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
          Ativo
        </label>
        <div className="mt-5 flex items-start gap-2">
          <ActionButton action={deleteWorkflowAction.bind(null, workflow.id)} className="btn btn-danger" confirm="Excluir este fluxo?">
            Excluir
          </ActionButton>
          <ActionButton action={async () => { const s = await save(); return s.ok ? runWorkflowAction(workflow.id) : s; }} className="btn" pendingLabel="Executando…">
            <Play size={14} /> Salvar e executar
          </ActionButton>
          <ActionButton action={save} className="btn btn-primary" pendingLabel="Salvando…">
            Salvar
          </ActionButton>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4">
        <div className="card relative h-[60dvh] overflow-hidden lg:h-auto">
          <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-1.5">
            {(Object.keys(NODE_TYPES) as NodeType[])
              .filter((t) => (t.startsWith("trigger.") ? !hasTrigger : true))
              .map((t) => {
                const Icon = ICON[t];
                return (
                  <button key={t} type="button" className="btn btn-sm shadow-sm" title={NODE_TYPES[t].description} onClick={() => addNode(t)}>
                    <Icon size={13} /> {NODE_TYPES[t].name}
                  </button>
                );
              })}
          </div>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, n) => setSelectedId(n.id)}
            onPaneClick={() => setSelectedId(null)}
            fitView
            fitViewOptions={{ padding: 0.4, maxZoom: 1 }}
            defaultEdgeOptions={{ style: { strokeWidth: 1.5, stroke: "#9a968c" } }}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={20} color="#dcd9cf" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>

        <aside className="flex min-h-0 flex-col gap-4 overflow-y-auto">
          <section className="card p-4">
            {!selected ? (
              <>
                <h2 className="font-semibold">Etapa</h2>
                <p className="mt-1 text-muted">Clique em uma etapa para configurar. Arraste de um ponto ao outro para ligar etapas. Selecione uma ligação e aperte Delete para remover.</p>
              </>
            ) : (
              <div className="flex flex-col gap-3">
                <div>
                  <p className="text-xs text-muted">{NODE_TYPES[selected.data.nodeType].name}</p>
                  <p className="text-xs text-faint">{NODE_TYPES[selected.data.nodeType].description}</p>
                </div>
                <label>
                  <span className="label">Nome da etapa</span>
                  <input className="input" value={selected.data.label} onChange={(e) => patch(selected.id, { label: e.target.value })} />
                </label>
                <NodeConfig key={selected.id} node={selected} tools={tools} events={events} set={(k, v) => patchConfig(selected.id, k, v)} />
                <p className="text-xs text-faint">
                  Use <code className="font-mono">{"{{trigger.campo}}"}</code> para dados do gatilho e <code className="font-mono">{`{{nodes.${"<id>"}.campo}}`}</code> para o resultado de outra etapa. Id desta etapa:{" "}
                  <code className="font-mono">{selected.id}</code>
                </p>
                <button type="button" className="btn btn-danger btn-sm self-start" onClick={removeSelected}>
                  Remover etapa
                </button>
              </div>
            )}
          </section>

          <section className="card p-4">
            <h2 className="mb-2 font-semibold">Execuções recentes</h2>
            {runs.length === 0 && <p className="text-muted">Nenhuma execução ainda.</p>}
            <ul className="flex flex-col gap-1">
              {runs.map((r) => (
                <li key={r.id}>
                  <button type="button" className="flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left hover:bg-wash" onClick={() => setOpenRun(openRun === r.id ? null : r.id)}>
                    <span>
                      <span className={`mr-2 inline-block size-2 rounded-full ${r.status === "ok" ? "bg-accent" : r.status === "error" ? "bg-bad" : "bg-warn"}`} />
                      {r.status === "ok" ? "Concluído" : r.status === "error" ? "Falhou" : "Rodando"}
                    </span>
                    <span className="text-xs text-muted">
                      {r.trigger} · {new Date(r.started_at.replace(" ", "T") + "Z").toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                    </span>
                  </button>
                  {openRun === r.id && (
                    <ol className="mt-1 mb-2 ml-3 flex flex-col gap-1.5 border-l border-line pl-3">
                      {r.log.map((l, i) => (
                        <li key={i}>
                          <p className={l.status === "error" ? "font-medium text-bad" : "font-medium"}>{l.label}</p>
                          <pre className="max-h-32 overflow-auto font-mono text-[11px] whitespace-pre-wrap text-muted">{l.error ?? JSON.stringify(l.output, null, 1)?.slice(0, 600)}</pre>
                        </li>
                      ))}
                      {r.log.length === 0 && <li className="text-bad">{r.error}</li>}
                    </ol>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

function NodeConfig({ node, tools, events, set }: { node: FNode; tools: Props["tools"]; events: Props["events"]; set: (key: string, value: unknown) => void }) {
  const c = node.data.config;
  const [inputText, setInputText] = useState(() => JSON.stringify(c.input ?? {}, null, 2));
  const [inputError, setInputError] = useState("");
  switch (node.data.nodeType) {
    case "trigger.cron":
      return (
        <label>
          <span className="label">Expressão cron (horário de Brasília)</span>
          <input className="input font-mono" value={String(c.cron ?? "")} onChange={(e) => set("cron", e.target.value)} />
          <span className="mt-1 block text-xs text-faint">
            minuto hora dia mês dia-da-semana. Ex.: <code>*/15 * * * *</code> a cada 15 min; <code>0 8 * * 1-5</code> dias úteis às 8h.
          </span>
        </label>
      );
    case "trigger.event":
      return (
        <label>
          <span className="label">Evento</span>
          <select className="input" value={String(c.event ?? "")} onChange={(e) => set("event", e.target.value)}>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.label}
              </option>
            ))}
          </select>
        </label>
      );
    case "action.tool": {
      const tool = tools.find((t) => t.name === c.tool);
      return (
        <>
          <label>
            <span className="label">Ferramenta</span>
            <select className="input font-mono" value={String(c.tool ?? "")} onChange={(e) => set("tool", e.target.value)}>
              <option value="">Escolha</option>
              {tools.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
            {tool && <span className="mt-1 block text-xs text-faint">{tool.description}</span>}
          </label>
          <label>
            <span className="label">Parâmetros (JSON)</span>
            <textarea
              className="input font-mono text-xs"
              rows={6}
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                try {
                  set("input", JSON.parse(e.target.value || "{}"));
                  setInputError("");
                } catch {
                  setInputError("JSON inválido: a última versão válida é a que será salva.");
                }
              }}
            />
            {inputError && <span className="mt-1 block text-xs text-bad">{inputError}</span>}
          </label>
        </>
      );
    }
    case "action.agent":
      return (
        <label>
          <span className="label">Tarefa para o agente</span>
          <textarea className="input" rows={7} value={String(c.prompt ?? "")} onChange={(e) => set("prompt", e.target.value)} placeholder="Ex.: Veja os pedidos de ontem e avise se algum produto vendeu acima do normal." />
          <span className="mt-1 block text-xs text-faint">O agente recebe os dados do gatilho e pode usar todas as ferramentas.</span>
        </label>
      );
    case "action.notify":
      return (
        <>
          <label>
            <span className="label">Título</span>
            <input className="input" value={String(c.title ?? "")} onChange={(e) => set("title", e.target.value)} />
          </label>
          <label>
            <span className="label">Mensagem</span>
            <textarea className="input" rows={3} value={String(c.message ?? "")} onChange={(e) => set("message", e.target.value)} />
          </label>
        </>
      );
    case "logic.condition":
      return (
        <>
          <label>
            <span className="label">Valor</span>
            <input className="input font-mono" value={String(c.left ?? "")} onChange={(e) => set("left", e.target.value)} placeholder="{{trigger.order.total}}" />
          </label>
          <label>
            <span className="label">Comparação</span>
            <select className="input" value={String(c.op ?? "==")} onChange={(e) => set("op", e.target.value)}>
              {CONDITION_OPS.map((op) => (
                <option key={op}>{op}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">Comparar com</span>
            <input className="input font-mono" value={String(c.right ?? "")} onChange={(e) => set("right", e.target.value)} />
          </label>
        </>
      );
    default:
      return null;
  }
}
