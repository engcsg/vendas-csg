import { CronExpressionParser } from "cron-parser";
import { db } from "../db";
import { logActivity, type AppEvent } from "../events";
import type { FlowGraph, FlowNode, RunLogEntry } from "./types";

export type Workflow = {
  id: number;
  name: string;
  description: string;
  enabled: number;
  graph_json: string;
  created_by: string;
  last_cron_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkflowRun = {
  id: number;
  workflow_id: number;
  status: "running" | "ok" | "error";
  trigger: string;
  payload_json: string;
  log_json: string;
  error: string;
  started_at: string;
  finished_at: string | null;
};

const TZ = "America/Sao_Paulo";
const MAX_STEPS = 60;

export function listWorkflows() {
  return db()
    .prepare(
      `SELECT w.*, (SELECT status || ' em ' || started_at FROM workflow_runs r WHERE r.workflow_id = w.id ORDER BY r.id DESC LIMIT 1) AS last_run
       FROM workflows w ORDER BY w.id`,
    )
    .all() as Array<Workflow & { last_run: string | null }>;
}

export function getWorkflow(id: number): Workflow | undefined {
  return db().prepare("SELECT * FROM workflows WHERE id = ?").get(id) as Workflow | undefined;
}

export function listRuns(workflowId: number, limit = 20): WorkflowRun[] {
  return db().prepare("SELECT * FROM workflow_runs WHERE workflow_id = ? ORDER BY id DESC LIMIT ?").all(workflowId, limit) as WorkflowRun[];
}

export function triggerOf(graph: FlowGraph): FlowNode | undefined {
  return graph.nodes.find((n) => n.type.startsWith("trigger."));
}

/** Confere a estrutura do grafo antes de salvar; a mensagem volta para quem montou (pessoa ou agente). */
export function validateGraph(graph: FlowGraph) {
  const triggers = graph.nodes.filter((n) => n.type.startsWith("trigger."));
  if (triggers.length !== 1) throw new Error("O fluxo precisa de exatamente um gatilho.");
  const ids = new Set(graph.nodes.map((n) => n.id));
  if (ids.size !== graph.nodes.length) throw new Error("Há nós com o mesmo id.");
  for (const e of graph.edges) {
    if (!ids.has(e.source) || !ids.has(e.target)) throw new Error(`A ligação ${e.id} aponta para um nó que não existe.`);
  }
  const t = triggers[0];
  if (t.type === "trigger.cron") {
    try {
      CronExpressionParser.parse(String(t.config.cron ?? ""), { tz: TZ });
    } catch {
      throw new Error(`Expressão cron inválida: "${t.config.cron}". Use 5 campos, ex.: "0 8 * * *".`);
    }
  }
  if (t.type === "trigger.event" && !t.config.event) throw new Error("Escolha o evento do gatilho.");
  for (const n of graph.nodes) {
    if (n.type === "action.tool" && !n.config.tool) throw new Error(`O nó "${n.label}" não tem ferramenta definida.`);
    if (n.type === "action.agent" && !String(n.config.prompt ?? "").trim()) throw new Error(`O nó "${n.label}" não tem a tarefa do agente.`);
  }
}

export function saveWorkflow(w: { id?: number; name: string; description: string; enabled: boolean; graph: FlowGraph; createdBy?: string }): Workflow {
  if (!w.name.trim()) throw new Error("Dê um nome ao fluxo.");
  validateGraph(w.graph);
  const json = JSON.stringify(w.graph);
  if (w.id) {
    if (!getWorkflow(w.id)) throw new Error("Fluxo não encontrado.");
    db()
      .prepare("UPDATE workflows SET name = ?, description = ?, enabled = ?, graph_json = ?, updated_at = datetime('now') WHERE id = ?")
      .run(w.name, w.description, w.enabled ? 1 : 0, json, w.id);
    return getWorkflow(w.id)!;
  }
  const info = db()
    .prepare("INSERT INTO workflows (name, description, enabled, graph_json, created_by, last_cron_at) VALUES (?, ?, ?, ?, ?, datetime('now'))")
    .run(w.name, w.description, w.enabled ? 1 : 0, json, w.createdBy ?? "user");
  return getWorkflow(Number(info.lastInsertRowid))!;
}

export function deleteWorkflow(id: number) {
  db().prepare("DELETE FROM workflows WHERE id = ?").run(id);
}

export function setWorkflowEnabled(id: number, enabled: boolean) {
  db().prepare("UPDATE workflows SET enabled = ?, last_cron_at = datetime('now') WHERE id = ?").run(enabled ? 1 : 0, id);
}

// ---------- Modelos {{caminho.do.dado}} ----------

function lookup(scope: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => (acc != null && typeof acc === "object" ? (acc as Record<string, unknown>)[key] : undefined), scope);
}

/** Substitui {{a.b}} pelos dados da execução. Um valor que é só um modelo mantém o tipo original (número, objeto). */
export function render(value: unknown, scope: Record<string, unknown>): unknown {
  if (typeof value === "string") {
    const whole = value.match(/^\s*\{\{\s*([\w.]+)\s*\}\}\s*$/);
    if (whole) return lookup(scope, whole[1]);
    return value.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, p) => {
      const v = lookup(scope, p);
      return v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    });
  }
  if (Array.isArray(value)) return value.map((v) => render(v, scope));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, render(v, scope)]));
  }
  return value;
}

export function evalCondition(left: unknown, op: string, right: unknown): boolean {
  const num = (v: unknown) => (typeof v === "number" ? v : Number(String(v).replace(",", ".")));
  const bothNumeric = left !== "" && right !== "" && left != null && right != null && !Number.isNaN(num(left)) && !Number.isNaN(num(right));
  const empty = left == null || left === "" || (Array.isArray(left) && left.length === 0);
  switch (op) {
    case "==":
      return bothNumeric ? num(left) === num(right) : String(left ?? "") === String(right ?? "");
    case "!=":
      return bothNumeric ? num(left) !== num(right) : String(left ?? "") !== String(right ?? "");
    case ">":
      return num(left) > num(right);
    case ">=":
      return num(left) >= num(right);
    case "<":
      return num(left) < num(right);
    case "<=":
      return num(left) <= num(right);
    case "contém":
      return String(left ?? "").toLowerCase().includes(String(right ?? "").toLowerCase());
    case "vazio":
      return empty;
    case "não vazio":
      return !empty;
    default:
      throw new Error(`Operador desconhecido: ${op}`);
  }
}

async function execNode(node: FlowNode, scope: Record<string, unknown>): Promise<{ output: unknown; branch?: "true" | "false" }> {
  const cfg = render(node.config, scope) as Record<string, unknown>;
  switch (node.type) {
    case "action.tool": {
      const { runTool } = await import("../ai/tools");
      return { output: await runTool(String(cfg.tool), cfg.input ?? {}, { actor: "workflow" }) };
    }
    case "action.agent": {
      const { createSession, sendToSession } = await import("../ai/agent");
      const session = createSession("task", `Fluxo: ${node.label}`);
      const context = `Dados do gatilho deste fluxo:\n${JSON.stringify(scope.trigger ?? {}, null, 2)}`;
      const result = await sendToSession(session.id, `${String(cfg.prompt)}\n\n${context}`, { actor: "workflow" });
      return { output: { text: result.text, session_id: session.id } };
    }
    case "action.notify":
      logActivity("workflow", String(cfg.title || node.label), String(cfg.message ?? ""));
      return { output: { notified: true } };
    case "logic.condition": {
      const result = evalCondition(cfg.left, String(cfg.op ?? "=="), cfg.right);
      return { output: { result }, branch: result ? "true" : "false" };
    }
    default:
      return { output: scope.trigger };
  }
}

/** Executa um fluxo do gatilho em diante, seguindo as ligações. Um nó com erro interrompe a execução. */
export async function runWorkflow(workflowId: number, trigger: string, payload: Record<string, unknown>) {
  const wf = getWorkflow(workflowId);
  if (!wf) throw new Error("Fluxo não encontrado.");
  const graph = JSON.parse(wf.graph_json) as FlowGraph;
  const runId = Number(
    db().prepare("INSERT INTO workflow_runs (workflow_id, trigger, payload_json) VALUES (?, ?, ?)").run(workflowId, trigger, JSON.stringify(payload)).lastInsertRowid,
  );
  const log: RunLogEntry[] = [];
  const scope: Record<string, unknown> = { trigger: payload, nodes: {} as Record<string, unknown> };
  let error = "";
  try {
    const start = triggerOf(graph);
    if (!start) throw new Error("Fluxo sem gatilho.");
    const queue: FlowNode[] = [start];
    const seen = new Set<string>();
    let steps = 0;
    while (queue.length) {
      const node = queue.shift()!;
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      if (++steps > MAX_STEPS) throw new Error("Fluxo interrompido: passos demais.");
      let branch: string | undefined;
      try {
        const res = await execNode(node, scope);
        (scope.nodes as Record<string, unknown>)[node.id] = res.output;
        branch = res.branch;
        log.push({ node_id: node.id, label: node.label, type: node.type, status: "ok", output: res.output, at: new Date().toISOString() });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        log.push({ node_id: node.id, label: node.label, type: node.type, status: "error", error: message, at: new Date().toISOString() });
        throw new Error(`"${node.label}": ${message}`);
      }
      for (const e of graph.edges) {
        if (e.source !== node.id) continue;
        if (branch && (e.sourceHandle ?? "true") !== branch) continue;
        const next = graph.nodes.find((n) => n.id === e.target);
        if (next) queue.push(next);
      }
    }
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
    logActivity("workflow", `Fluxo falhou: ${wf.name}`, error, `/fluxos/${workflowId}`);
  }
  db()
    .prepare("UPDATE workflow_runs SET status = ?, log_json = ?, error = ?, finished_at = datetime('now') WHERE id = ?")
    .run(error ? "error" : "ok", JSON.stringify(log), error, runId);
  return { run_id: runId, status: error ? "error" : "ok", error: error || undefined, steps: log.map((l) => ({ node: l.label, status: l.status, error: l.error })) };
}

/** Roda os fluxos ativos cujo gatilho é o evento emitido. */
export async function dispatchEvent(event: AppEvent, payload: Record<string, unknown>) {
  for (const wf of listWorkflows()) {
    if (!wf.enabled) continue;
    const t = triggerOf(JSON.parse(wf.graph_json) as FlowGraph);
    if (t?.type === "trigger.event" && t.config.event === event) {
      await runWorkflow(wf.id, event, payload).catch((err) => console.error(`[fluxos] ${wf.name}:`, err));
    }
  }
}

/** Chamado a cada minuto: roda os fluxos agendados cujo horário passou desde a última checagem. */
export async function runDueCronWorkflows(now = new Date()) {
  for (const wf of listWorkflows()) {
    if (!wf.enabled) continue;
    const t = triggerOf(JSON.parse(wf.graph_json) as FlowGraph);
    if (t?.type !== "trigger.cron") continue;
    const last = new Date((wf.last_cron_at ?? wf.created_at).replace(" ", "T") + "Z");
    let due = false;
    try {
      const next = CronExpressionParser.parse(String(t.config.cron), { currentDate: last, tz: TZ }).next().toDate();
      due = next.getTime() <= now.getTime();
    } catch {
      continue;
    }
    if (!due) continue;
    // Marca antes de rodar: se a execução demorar, o próximo tique não dispara em dobro.
    db().prepare("UPDATE workflows SET last_cron_at = ? WHERE id = ?").run(now.toISOString().slice(0, 19).replace("T", " "), wf.id);
    await runWorkflow(wf.id, "agendamento", { fired_at: now.toISOString() }).catch((err) => console.error(`[fluxos] ${wf.name}:`, err));
  }
}
