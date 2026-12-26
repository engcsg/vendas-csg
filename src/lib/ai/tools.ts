import { z } from "zod";
import { db } from "../db";
import { logActivity } from "../events";
import { MARKETPLACES, connected } from "../marketplaces";
import { importListings } from "../services/import";
import { changeListingState, publishListing, syncOrders, validateListing, autonomy } from "../services/listings";
import {
  adjustStock,
  createProduct,
  getListing,
  getProduct,
  listAccounts,
  listListings,
  listOrderItems,
  listOrders,
  listProducts,
  publicListing,
  publicProduct,
  salesSummary,
  saveListingDraft,
  saveReview,
  updateProduct,
} from "../store";
import type { FlowGraph } from "../workflows/types";

export type ToolContext = { actor: "agent" | "workflow"; sessionId?: number };

type ToolDef<S extends z.ZodType> = {
  name: string;
  description: string;
  schema: S;
  run: (input: z.infer<S>, ctx: ToolContext) => unknown | Promise<unknown>;
};

function tool<S extends z.ZodType>(def: ToolDef<S>): ToolDef<z.ZodType> {
  return def as unknown as ToolDef<z.ZodType>;
}

const attr = z.object({ id: z.string().describe("ID do atributo no marketplace, ex.: BRAND"), value: z.string() });
const marketplace = z.string().describe(`Marketplace: ${Object.keys(MARKETPLACES).join(" | ")}`);

const productFields = {
  name: z.string().optional(),
  sku: z.string().optional(),
  brand: z.string().optional(),
  model: z.string().optional(),
  description: z.string().optional(),
  condition: z.enum(["new", "used"]).optional(),
  gtin: z.string().optional(),
  cost: z.number().nonnegative().optional().describe("Custo unitário em reais"),
  price: z.number().nonnegative().optional().describe("Preço de venda em reais"),
  min_stock: z.number().int().nonnegative().optional(),
  weight_g: z.number().int().nonnegative().optional(),
  warranty: z.string().optional().describe('Ex.: "90 dias"'),
  attributes: z.array(attr).optional(),
};

function toProductInput(i: z.infer<z.ZodObject<typeof productFields>>) {
  const { cost, price, ...rest } = i;
  return {
    ...rest,
    ...(cost !== undefined ? { cost_cents: Math.round(cost * 100) } : {}),
    ...(price !== undefined ? { price_cents: Math.round(price * 100) } : {}),
  };
}

const graphSchema = z.object({
  nodes: z.array(
    z.object({
      id: z.string(),
      type: z.enum(["trigger.manual", "trigger.cron", "trigger.event", "action.tool", "action.agent", "action.notify", "logic.condition"]),
      label: z.string(),
      position: z.object({ x: z.number(), y: z.number() }),
      config: z.record(z.string(), z.unknown()),
    }),
  ),
  edges: z.array(z.object({ id: z.string(), source: z.string(), target: z.string(), sourceHandle: z.string().nullish() })),
});

export const TOOLS: ToolDef<z.ZodType>[] = [
  tool({
    name: "list_products",
    description: "Lista produtos cadastrados (id, SKU, nome, preço, estoque). Use query para buscar por nome, SKU ou marca.",
    schema: z.object({ query: z.string().optional(), include_archived: z.boolean().optional() }),
    run: (i) =>
      listProducts({ query: i.query, status: i.include_archived ? undefined : "active" }).map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        price: p.price_cents / 100,
        stock: p.stock,
        min_stock: p.min_stock,
      })),
  }),
  tool({
    name: "get_product",
    description: "Dados completos de um produto, com os anúncios que ele já tem em cada marketplace.",
    schema: z.object({ product_id: z.number().int() }),
    run: (i) => {
      const p = getProduct(i.product_id);
      if (!p) throw new Error("Produto não encontrado.");
      return { ...publicProduct(p), listings: listListings({ productId: p.id }).map((l) => ({ id: l.id, marketplace: l.marketplace, status: l.status, title: l.title })) };
    },
  }),
  tool({
    name: "create_product",
    description: "Cadastra um produto. Só o nome é obrigatório; o SKU é gerado se faltar.",
    schema: z.object({ ...productFields, name: z.string(), stock: z.number().int().nonnegative().optional() }),
    run: (i) => publicProduct(createProduct({ ...toProductInput(i), stock: i.stock })),
  }),
  tool({
    name: "update_product",
    description: "Altera campos do cadastro de um produto. Para estoque, use adjust_stock.",
    schema: z.object({ product_id: z.number().int(), ...productFields }),
    run: ({ product_id, ...fields }) => publicProduct(updateProduct(product_id, toProductInput(fields))),
  }),
  tool({
    name: "adjust_stock",
    description: "Soma (ou subtrai, com delta negativo) unidades ao estoque de um produto. O novo saldo é levado aos anúncios publicados.",
    schema: z.object({ product_id: z.number().int(), delta: z.number().int(), reason: z.string().describe("Motivo, ex.: 'Reposição'") }),
    run: (i) => {
      const p = adjustStock(i.product_id, i.delta, i.reason, "agente");
      return { product_id: p.id, stock: p.stock };
    },
  }),
  tool({
    name: "list_marketplaces",
    description: "Marketplaces suportados, tipos de anúncio de cada um e se há conta conectada.",
    schema: z.object({}),
    run: () =>
      Object.values(MARKETPLACES).map((m) => ({
        id: m.id,
        name: m.name,
        listing_types: m.listingTypes,
        connected_accounts: listAccounts(m.id).filter((a) => a.status === "connected").map((a) => a.nickname),
      })),
  }),
  tool({
    name: "predict_category",
    description: "Sugere categorias do marketplace para um título de produto.",
    schema: z.object({ marketplace, title: z.string() }),
    run: async (i) => {
      const { adapter, account } = connected(i.marketplace);
      return adapter.predictCategory(account, i.title);
    },
  }),
  tool({
    name: "get_category_attributes",
    description: "Regras de uma categoria: limite de caracteres do título e atributos (obrigatórios e opcionais, com valores aceitos).",
    schema: z.object({ marketplace, category_id: z.string() }),
    run: async (i) => {
      const { adapter, account } = connected(i.marketplace);
      return adapter.getCategoryInfo(account, i.category_id);
    },
  }),
  tool({
    name: "list_listings",
    description: "Lista anúncios, com filtro opcional por status ou produto.",
    schema: z.object({ status: z.string().optional(), product_id: z.number().int().optional() }),
    run: (i) =>
      listListings({ status: i.status, productId: i.product_id }).map((l) => ({
        id: l.id,
        product_id: l.product_id,
        product: l.product_name,
        marketplace: l.marketplace,
        status: l.status,
        title: l.title,
        price: l.price_cents / 100,
        review_score: l.review_score,
        external_id: l.external_id,
      })),
  }),
  tool({
    name: "get_listing",
    description: "Dados completos de um anúncio, incluindo a última revisão.",
    schema: z.object({ listing_id: z.number().int() }),
    run: (i) => {
      const l = getListing(i.listing_id);
      if (!l) throw new Error("Anúncio não encontrado.");
      return publicListing(l);
    },
  }),
  tool({
    name: "save_listing_draft",
    description:
      "Cria ou atualiza o rascunho do anúncio de um produto em um marketplace. Envie só os campos que quer mudar. Alterar um rascunho apaga a revisão e a aprovação anteriores.",
    schema: z.object({
      product_id: z.number().int(),
      marketplace,
      title: z.string().optional(),
      description: z.string().optional(),
      category_id: z.string().optional(),
      category_name: z.string().optional(),
      listing_type: z.string().optional().describe("ID do tipo de anúncio, veja list_marketplaces"),
      price: z.number().positive().optional().describe("Preço do anúncio em reais"),
      attributes: z.array(attr).optional(),
    }),
    run: ({ product_id, marketplace: mk, price, ...draft }) => {
      if (!MARKETPLACES[mk]) throw new Error(`Marketplace desconhecido: ${mk}`);
      const l = saveListingDraft(product_id, mk, { ...draft, ...(price !== undefined ? { price_cents: Math.round(price * 100) } : {}) });
      return publicListing(l);
    },
  }),
  tool({
    name: "validate_listing",
    description: "Valida o rascunho no marketplace sem publicar. Retorna os erros que impediriam a publicação.",
    schema: z.object({ listing_id: z.number().int() }),
    run: (i) => validateListing(i.listing_id),
  }),
  tool({
    name: "submit_listing_review",
    description:
      "Registra o parecer da revisão de um anúncio. Chame uma vez, depois de salvar o rascunho final e validar. Qualquer problema com severity 'blocker' exige verdict 'needs_changes'.",
    schema: z.object({
      listing_id: z.number().int(),
      score: z.number().int().min(0).max(100),
      verdict: z.enum(["approved", "needs_changes"]),
      summary: z.string().describe("Duas ou três frases para o vendedor"),
      issues: z.array(
        z.object({
          severity: z.enum(["blocker", "warning", "suggestion"]),
          field: z.string().describe("Campo afetado: título, categoria, atributos, descrição, preço, imagens, estoque"),
          message: z.string(),
          suggestion: z.string().optional(),
        }),
      ),
    }),
    run: ({ listing_id, ...r }) => {
      const l = getListing(listing_id);
      if (!l) throw new Error("Anúncio não encontrado.");
      const blocked = r.issues.some((x) => x.severity === "blocker");
      const review = { ...r, verdict: blocked ? ("needs_changes" as const) : r.verdict, reviewed_at: new Date().toISOString() };
      saveReview(listing_id, review);
      logActivity("review", `Revisão da IA: nota ${r.score}`, l.title, `/anuncios/${listing_id}`);
      import("../events").then((m) => m.emit("listing.reviewed", { listing: { id: listing_id, marketplace: l.marketplace, title: l.title, product_id: l.product_id }, review: { score: r.score, verdict: review.verdict } }));
      return { saved: true, verdict: review.verdict, autonomy_mode: autonomy() };
    },
  }),
  tool({
    name: "publish_listing",
    description:
      "Publica o anúncio no marketplace. No modo de aprovação, só funciona depois que o usuário aprovou o anúncio na tela; no modo automático, exige revisão aprovada sem bloqueios.",
    schema: z.object({ listing_id: z.number().int() }),
    run: (i) => publishListing(i.listing_id, "agent"),
  }),
  tool({
    name: "set_listing_state",
    description: "Pausa, reativa ou encerra um anúncio publicado. Encerrar não tem volta.",
    schema: z.object({ listing_id: z.number().int(), state: z.enum(["active", "paused", "closed"]) }),
    run: (i) => changeListingState(i.listing_id, i.state),
  }),
  tool({
    name: "start_listing_flow",
    description:
      "Inicia em segundo plano o fluxo completo de anúncio de um produto: o agente monta, revisa e (se publish for true e as regras permitirem) publica. Use em fluxos; em conversa, prefira fazer os passos você mesmo.",
    schema: z.object({ product_id: z.coerce.number().int(), marketplace, publish: z.coerce.boolean().optional() }),
    run: async (i) => {
      const { startListingFlow } = await import("./tasks");
      return startListingFlow(i.product_id, i.marketplace, { publish: Boolean(i.publish) });
    },
  }),
  tool({
    name: "import_listings",
    description:
      "Importa para o app os anúncios ativos e pausados que já existem na conta do marketplace, criando os produtos (ou vinculando pelo SKU). Não duplica o que já foi importado. Use só quando o usuário pedir.",
    schema: z.object({ marketplace }),
    run: async (i) => {
      const account = listAccounts(i.marketplace).find((a) => a.status === "connected");
      if (!account) throw new Error("Nenhuma conta conectada nesse marketplace.");
      const r = await importListings(account.id);
      return { ...r, skipped: r.skipped.slice(0, 30) };
    },
  }),
  tool({
    name: "sync_orders",
    description: "Busca pedidos recentes nos marketplaces conectados, grava os novos e baixa o estoque.",
    schema: z.object({ marketplace: z.string().optional(), days: z.number().int().min(1).max(60).optional() }),
    run: (i) => syncOrders(i.marketplace, i.days ?? 7),
  }),
  tool({
    name: "list_orders",
    description: "Lista pedidos dos últimos N dias, do mais recente para o mais antigo.",
    schema: z.object({ days: z.number().int().min(1).max(365).optional(), status: z.enum(["paid", "pending", "cancelled", "shipped", "delivered"]).optional() }),
    run: (i) =>
      listOrders({ days: i.days ?? 30, status: i.status, limit: 100 }).map((o) => ({
        id: o.id,
        marketplace: o.marketplace,
        external_id: o.external_id,
        status: o.status,
        buyer: o.buyer,
        total: o.total_cents / 100,
        fee: o.fee_cents / 100,
        ordered_at: o.ordered_at,
        items: listOrderItems(o.id).map((it) => ({ sku: it.sku, title: it.title, quantity: it.quantity })),
      })),
  }),
  tool({
    name: "sales_summary",
    description: "Resumo de vendas pagas dos últimos N dias: faturamento, pedidos, ticket médio, lucro estimado, série diária e produtos mais vendidos.",
    schema: z.object({ days: z.number().int().min(1).max(365) }),
    run: (i) => salesSummary(i.days),
  }),
  tool({
    name: "memory_save",
    description:
      "Guarda um fato durável na sua memória (preferências do vendedor, regras de preço, decisões). O conteúdo aparece no seu contexto em todas as conversas futuras. Use a mesma chave para atualizar.",
    schema: z.object({ key: z.string().describe("Identificador curto, ex.: 'politica-de-preco'"), content: z.string() }),
    run: (i) => {
      db()
        .prepare("INSERT INTO agent_memory (key, content) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET content = excluded.content, updated_at = datetime('now')")
        .run(i.key, i.content);
      return { saved: i.key };
    },
  }),
  tool({
    name: "memory_delete",
    description: "Apaga uma entrada da memória.",
    schema: z.object({ key: z.string() }),
    run: (i) => ({ deleted: db().prepare("DELETE FROM agent_memory WHERE key = ?").run(i.key).changes > 0 }),
  }),
  tool({
    name: "read_skill",
    description: "Lê uma skill: procedimento escrito que você deve seguir para um tipo de tarefa.",
    schema: z.object({ name: z.string() }),
    run: (i) => {
      const s = db().prepare("SELECT name, description, content FROM agent_skills WHERE name = ?").get(i.name);
      if (!s) throw new Error(`Skill "${i.name}" não existe.`);
      return s;
    },
  }),
  tool({
    name: "save_skill",
    description: "Cria ou atualiza uma skill quando você aprende um procedimento que vale repetir.",
    schema: z.object({ name: z.string().regex(/^[a-z0-9-]+$/), description: z.string(), content: z.string() }),
    run: (i) => {
      db()
        .prepare(
          "INSERT INTO agent_skills (name, description, content) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET description = excluded.description, content = excluded.content, updated_at = datetime('now')",
        )
        .run(i.name, i.description, i.content);
      return { saved: i.name };
    },
  }),
  tool({
    name: "list_workflows",
    description: "Lista os fluxos de automação e a última execução de cada um.",
    schema: z.object({}),
    run: async () => (await import("../workflows/engine")).listWorkflows().map((w) => ({ id: w.id, name: w.name, description: w.description, enabled: Boolean(w.enabled), last_run: w.last_run })),
  }),
  tool({
    name: "get_workflow",
    description: "Retorna o grafo completo de um fluxo.",
    schema: z.object({ workflow_id: z.number().int() }),
    run: async (i) => {
      const w = (await import("../workflows/engine")).getWorkflow(i.workflow_id);
      if (!w) throw new Error("Fluxo não encontrado.");
      return { id: w.id, name: w.name, description: w.description, enabled: Boolean(w.enabled), graph: JSON.parse(w.graph_json) };
    },
  }),
  tool({
    name: "save_workflow",
    description: "Cria (sem workflow_id) ou substitui um fluxo de automação. Leia a skill 'criar-fluxo' antes de montar o grafo.",
    schema: z.object({ workflow_id: z.number().int().optional(), name: z.string(), description: z.string(), enabled: z.boolean(), graph: graphSchema }),
    run: async (i) => {
      const w = (await import("../workflows/engine")).saveWorkflow({ id: i.workflow_id, name: i.name, description: i.description, enabled: i.enabled, graph: i.graph as FlowGraph, createdBy: "agente" });
      return { id: w.id, name: w.name, enabled: Boolean(w.enabled), edit_url: `/fluxos/${w.id}` };
    },
  }),
  tool({
    name: "run_workflow",
    description: "Executa um fluxo agora e retorna o registro da execução.",
    schema: z.object({ workflow_id: z.number().int() }),
    run: async (i, ctx) => {
      if (ctx.actor === "workflow") throw new Error("Um fluxo não pode disparar outro fluxo.");
      return (await import("../workflows/engine")).runWorkflow(i.workflow_id, "agente", {});
    },
  }),
  tool({
    name: "notify",
    description: "Registra um aviso no painel do vendedor.",
    schema: z.object({ title: z.string(), message: z.string() }),
    run: (i) => {
      logActivity("agent", i.title, i.message);
      return { notified: true };
    },
  }),
];

const BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

export function toolNames() {
  return TOOLS.map((t) => ({ name: t.name, description: t.description }));
}

/** Definições no formato da API. O schema vem do Zod, então validação e contrato não divergem. */
export function toolDefinitions() {
  return TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: z.toJSONSchema(t.schema) as { type: "object"; [k: string]: unknown },
    eager_input_streaming: true,
  }));
}

/** Valida a entrada e executa a ferramenta. Usado pelo agente e pelos fluxos. */
export async function runTool(name: string, input: unknown, ctx: ToolContext): Promise<unknown> {
  const t = BY_NAME.get(name);
  if (!t) throw new Error(`Ferramenta desconhecida: ${name}`);
  const parsed = t.schema.safeParse(input ?? {});
  if (!parsed.success) {
    throw new Error(`Entrada inválida para ${name}: ${parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ")}`);
  }
  return t.run(parsed.data, ctx);
}
