import Link from "next/link";
import { createWorkflowAction, runWorkflowAction, toggleWorkflowAction } from "@/app/actions";
import { ActionButton } from "@/components/client";
import { Badge, PageHeader } from "@/components/ui";
import { EVENT_LABELS, type AppEvent } from "@/lib/events";
import { listWorkflows, triggerOf } from "@/lib/workflows/engine";
import type { FlowGraph } from "@/lib/workflows/types";

function triggerLabel(graph: FlowGraph) {
  const t = triggerOf(graph);
  if (!t) return "Sem gatilho";
  if (t.type === "trigger.cron") return `Agendado: ${t.config.cron}`;
  if (t.type === "trigger.event") return `Evento: ${EVENT_LABELS[t.config.event as AppEvent] ?? t.config.event}`;
  return "Manual";
}

export default function FluxosPage() {
  const workflows = listWorkflows();
  return (
    <>
      <PageHeader title="Fluxos" description="Automações em etapas. Monte no editor visual ou peça ao agente: “crie um fluxo que…”.">
        <Link href="/agente" className="btn btn-ai">
          Pedir ao agente
        </Link>
        <ActionButton action={createWorkflowAction} className="btn btn-primary">
          Novo fluxo
        </ActionButton>
      </PageHeader>
      <div className="flex flex-col gap-3">
        {workflows.map((w) => {
          const graph = JSON.parse(w.graph_json) as FlowGraph;
          return (
            <div key={w.id} className="card flex items-center gap-4 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Link href={`/fluxos/${w.id}`} className="truncate font-medium hover:underline">
                    {w.name}
                  </Link>
                  <Badge tone={w.enabled ? "good" : "neutral"}>{w.enabled ? "Ativo" : "Desativado"}</Badge>
                  {w.created_by === "agente" && <Badge tone="ai">Criado pelo agente</Badge>}
                </div>
                <p className="mt-0.5 truncate text-muted">{w.description || "Sem descrição"}</p>
                <p className="mt-1 text-xs text-faint">
                  {triggerLabel(graph)} · {graph.nodes.length} etapa(s)
                  {w.last_run && ` · última execução: ${w.last_run.replace("ok em", "ok em").replace("error em", "erro em")} UTC`}
                </p>
              </div>
              <ActionButton action={runWorkflowAction.bind(null, w.id)} className="btn btn-sm" pendingLabel="Executando…">
                Executar
              </ActionButton>
              <ActionButton action={toggleWorkflowAction.bind(null, w.id, !w.enabled)} className="btn btn-sm">
                {w.enabled ? "Desativar" : "Ativar"}
              </ActionButton>
              <Link href={`/fluxos/${w.id}`} className="btn btn-sm">
                Editar
              </Link>
            </div>
          );
        })}
      </div>
    </>
  );
}
