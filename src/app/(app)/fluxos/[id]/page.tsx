import { notFound } from "next/navigation";
import { FlowEditor } from "@/components/flow-editor";
import { toolNames } from "@/lib/ai/tools";
import { EVENT_LABELS } from "@/lib/events";
import { getWorkflow, listRuns } from "@/lib/workflows/engine";
import type { FlowGraph, RunLogEntry } from "@/lib/workflows/types";

export default async function FluxoPage({ params }: PageProps<"/fluxos/[id]">) {
  const { id } = await params;
  const wf = getWorkflow(Number(id));
  if (!wf) notFound();
  const runs = listRuns(wf.id, 10).map((r) => ({
    id: r.id,
    status: r.status,
    trigger: r.trigger,
    error: r.error,
    started_at: r.started_at,
    log: JSON.parse(r.log_json) as RunLogEntry[],
  }));
  return (
    <FlowEditor
      workflow={{ id: wf.id, name: wf.name, description: wf.description, enabled: Boolean(wf.enabled), graph: JSON.parse(wf.graph_json) as FlowGraph }}
      tools={toolNames()}
      events={Object.entries(EVENT_LABELS).map(([id, label]) => ({ id, label }))}
      runs={runs}
    />
  );
}
