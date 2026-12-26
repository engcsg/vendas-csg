export type NodeType = "trigger.manual" | "trigger.cron" | "trigger.event" | "action.tool" | "action.agent" | "action.notify" | "logic.condition";

export type FlowNode = {
  id: string;
  type: NodeType;
  label: string;
  position: { x: number; y: number };
  config: Record<string, unknown>;
};

export type FlowEdge = { id: string; source: string; target: string; sourceHandle?: string | null };

export type FlowGraph = { nodes: FlowNode[]; edges: FlowEdge[] };

export type RunLogEntry = {
  node_id: string;
  label: string;
  type: NodeType;
  status: "ok" | "error" | "skipped";
  output?: unknown;
  error?: string;
  at: string;
};

export const NODE_TYPES: Record<NodeType, { name: string; description: string; kind: "trigger" | "action" | "logic" }> = {
  "trigger.manual": { name: "Gatilho manual", description: "Roda quando você (ou o agente) clica em executar.", kind: "trigger" },
  "trigger.cron": { name: "Agendamento", description: "Roda em horários definidos por uma expressão cron.", kind: "trigger" },
  "trigger.event": { name: "Evento do sistema", description: "Roda quando algo acontece: novo pedido, estoque baixo...", kind: "trigger" },
  "action.tool": { name: "Ação", description: "Executa uma ferramenta do sistema (publicar, ajustar estoque...).", kind: "action" },
  "action.agent": { name: "Agente de IA", description: "Entrega uma tarefa em linguagem natural ao agente.", kind: "action" },
  "action.notify": { name: "Notificar", description: "Registra um aviso no painel.", kind: "action" },
  "logic.condition": { name: "Condição", description: "Segue por um caminho se verdadeiro e por outro se falso.", kind: "logic" },
};

export const CONDITION_OPS = ["==", "!=", ">", ">=", "<", "<=", "contém", "vazio", "não vazio"] as const;

function linear(nodes: Array<Omit<FlowNode, "position">>): FlowGraph {
  return {
    nodes: nodes.map((n, i) => ({ ...n, position: { x: 80 + i * 300, y: 120 } })),
    edges: nodes.slice(1).map((n, i) => ({ id: `e${i}`, source: nodes[i].id, target: n.id })),
  };
}

export const WORKFLOW_TEMPLATES: Array<{ name: string; description: string; enabled: boolean; graph: FlowGraph }> = [
  {
    name: "Sincronizar pedidos a cada 15 minutos",
    description: "Busca pedidos novos em todos os marketplaces conectados e baixa o estoque.",
    enabled: true,
    graph: linear([
      { id: "t", type: "trigger.cron", label: "A cada 15 min", config: { cron: "*/15 * * * *" } },
      { id: "sync", type: "action.tool", label: "Sincronizar pedidos", config: { tool: "sync_orders", input: {} } },
    ]),
  },
  {
    name: "Produto novo: IA revisa o anúncio",
    description: "Ao cadastrar um produto, o agente monta e revisa o anúncio do Mercado Livre.",
    enabled: false,
    graph: linear([
      { id: "t", type: "trigger.event", label: "Produto cadastrado", config: { event: "product.created" } },
      {
        id: "review",
        type: "action.tool",
        label: "Revisar com IA",
        config: { tool: "start_listing_flow", input: { product_id: "{{trigger.product.id}}", marketplace: "mercadolivre", publish: false } },
      },
    ]),
  },
  {
    name: "Estoque baixo: avisar no painel",
    description: "Quando um produto atinge o estoque mínimo, registra um aviso.",
    enabled: true,
    graph: linear([
      { id: "t", type: "trigger.event", label: "Estoque baixo", config: { event: "stock.low" } },
      {
        id: "n",
        type: "action.notify",
        label: "Avisar",
        config: { title: "Repor estoque", message: "{{trigger.product.name}} está com {{trigger.product.stock}} un. (mínimo {{trigger.product.min_stock}})." },
      },
    ]),
  },
  {
    name: "Resumo diário de vendas pelo agente",
    description: "Todo dia às 8h o agente analisa as vendas e deixa um resumo com recomendações.",
    enabled: false,
    graph: linear([
      { id: "t", type: "trigger.cron", label: "Todo dia às 8h", config: { cron: "0 8 * * *" } },
      {
        id: "a",
        type: "action.agent",
        label: "Analisar vendas",
        config: {
          prompt:
            "Analise as vendas dos últimos 7 dias e o estoque atual. Registre com a ferramenta notify um resumo curto com os destaques e até 3 recomendações práticas.",
        },
      },
    ]),
  },
];
