import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, test } from "node:test";
import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "vendas-test-"));
process.env.DATA_DIR = dataDir;
process.env.DB_FILE = ":memory:";

import { db, resetDbForTests, setSetting } from "../src/lib/db";
import { runAgent } from "../src/lib/ai/agent";
import type { Llm, LlmRequest } from "../src/lib/ai/llm";
import { startListingFlow } from "../src/lib/ai/tasks";
import { runTool } from "../src/lib/ai/tools";
import { approveListing, publishListing, simulateSale } from "../src/lib/services/listings";
import { addImage, adjustStock, createProduct, getListing, getProduct, listActivity, salesSummary, upsertAccount, upsertOrder } from "../src/lib/store";
import { evalCondition, listRuns, render, runDueCronWorkflows, runWorkflow, saveWorkflow, listWorkflows } from "../src/lib/workflows/engine";

const tick = () => new Promise((r) => setTimeout(r, 30));

/** Modelo roteirizado: cada item é a resposta de um turno. */
function scripted(turns: Array<Array<{ tool: string; input: unknown } | string>>): Llm & { requests: LlmRequest[] } {
  const requests: LlmRequest[] = [];
  let i = 0;
  return {
    requests,
    async run(req) {
      requests.push({ ...req, messages: [...req.messages] });
      const turn = turns[i++] ?? ["fim"];
      const content = turn.map((b, n) =>
        typeof b === "string" ? { type: "text", text: b, citations: null } : { type: "tool_use", id: `tu_${i}_${n}`, name: b.tool, input: b.input },
      );
      const hasTool = turn.some((b) => typeof b !== "string");
      return { id: `msg_${i}`, type: "message", role: "assistant", model: "teste", content, stop_reason: hasTool ? "tool_use" : "end_turn" } as unknown as BetaMessage;
    },
  };
}

function setup() {
  resetDbForTests();
  fs.mkdirSync(path.join(dataDir, "uploads"), { recursive: true });
  fs.writeFileSync(path.join(dataDir, "uploads", "foto.jpg"), "x");
  upsertAccount({ marketplace: "simulador", nickname: "Loja teste", external_user_id: "sim", access_token: "", refresh_token: "", expires_at: 0 });
  const p = createProduct({ name: "Fone Bluetooth X1", brand: "Acme", model: "X1", price_cents: 19990, cost_cents: 8000, stock: 5, min_stock: 2, description: "Fone sem fio." });
  addImage(p.id, "foto.jpg");
  return p;
}

const reviewTurns = (productId: number, listingId: number, publish: boolean) => [
  [{ tool: "read_skill", input: { name: "revisao-de-anuncio" } }, { tool: "get_product", input: { product_id: productId } }],
  [{ tool: "predict_category", input: { marketplace: "simulador", title: "Fone Bluetooth X1" } }],
  [{ tool: "save_listing_draft", input: { product_id: productId, marketplace: "simulador", title: "Fone Bluetooth Acme X1 Sem Fio", category_id: "SIM-ELETRONICOS", category_name: "Eletrônicos", listing_type: "classico" } }],
  [{ tool: "validate_listing", input: { listing_id: listingId } }],
  [{ tool: "submit_listing_review", input: { listing_id: listingId, score: 92, verdict: "approved", summary: "Pronto.", issues: [{ severity: "suggestion", field: "descrição", message: "Pode detalhar a bateria." }] } }],
  ...(publish ? [[{ tool: "publish_listing", input: { listing_id: listingId } }]] : []),
  ["Anúncio revisado."],
];

beforeEach(() => {});

test("fluxo completo: IA revisa, humano aprova, publica, venda baixa estoque e aparece no painel", async () => {
  const p = setup();
  const llm = scripted(reviewTurns(p.id, 1, true));
  const flow = startListingFlow(p.id, "simulador", { publish: true, llm });
  assert.equal(getListing(flow.listing_id)!.status, "reviewing");
  await flow.done;

  let listing = getListing(flow.listing_id)!;
  // Modo de aprovação: o agente revisou mas não conseguiu publicar sozinho.
  assert.equal(listing.status, "reviewed");
  assert.equal(listing.review_score, 92);
  assert.equal(listing.title, "Fone Bluetooth Acme X1 Sem Fio");
  assert.equal(listing.external_id, "");
  const publishResult = JSON.stringify(llm.requests.at(-1)!.messages.at(-1)!.content);
  assert.match(publishResult, /waiting_human_approval\\":true/);

  approveListing(listing.id);
  const res = await publishListing(listing.id, "user");
  assert.equal(res.published, true);
  listing = getListing(listing.id)!;
  assert.equal(listing.status, "active");
  assert.match(listing.external_id, /^SIM/);

  simulateSale(listing.id, 2);
  assert.equal(getProduct(p.id)!.stock, 3);
  const s = salesSummary(7);
  assert.equal(s.orders, 1);
  assert.equal(s.revenue, 399.8);
  assert.equal(s.units, 2);
  assert.equal(s.by_day.at(-1)!.orders, 1);
  assert.equal(s.top_products[0].units, 2);
});

test("modo automático: o agente publica sozinho quando a revisão aprova", async () => {
  const p = setup();
  setSetting("autonomy", "auto");
  const flow = startListingFlow(p.id, "simulador", { publish: true, llm: scripted(reviewTurns(p.id, 1, true)) });
  await flow.done;
  assert.equal(getListing(flow.listing_id)!.status, "active");
});

test("revisão com bloqueio nunca é publicada pelo agente, mesmo no modo automático", async () => {
  const p = setup();
  setSetting("autonomy", "auto");
  const turns = reviewTurns(p.id, 1, true);
  turns[4] = [{ tool: "submit_listing_review", input: { listing_id: 1, score: 95, verdict: "approved", summary: "x", issues: [{ severity: "blocker", field: "atributos", message: "Falta voltagem." }] } }];
  const flow = startListingFlow(p.id, "simulador", { publish: true, llm: scripted(turns) });
  await flow.done;
  const l = getListing(flow.listing_id)!;
  assert.equal(l.status, "reviewed");
  assert.equal(JSON.parse(l.review_json).verdict, "needs_changes");
});

test("agente que termina sem parecer deixa o anúncio em erro, não preso em 'revisando'", async () => {
  const p = setup();
  const flow = startListingFlow(p.id, "simulador", { publish: false, llm: scripted([["Não consegui."]]) });
  await flow.done;
  const l = getListing(flow.listing_id)!;
  assert.equal(l.status, "error");
  assert.match(l.last_error, /sem registrar o parecer/);
});

test("erro de ferramenta volta ao modelo como is_error e o laço continua", async () => {
  setup();
  const llm = scripted([[{ tool: "get_product", input: { product_id: 999 } }], [{ tool: "adjust_stock", input: { product_id: "abc" } }], ["ok"]]);
  const out = await runAgent({ messages: [{ role: "user", content: "oi" }], ctx: { actor: "agent" }, llm });
  assert.equal(out.text, "ok");
  const r1 = llm.requests[1].messages.at(-1)!.content as Array<{ is_error?: boolean; content: string }>;
  assert.equal(r1[0].is_error, true);
  assert.match(r1[0].content, /não encontrado/);
  const r2 = llm.requests[2].messages.at(-1)!.content as Array<{ is_error?: boolean; content: string }>;
  assert.match(r2[0].content, /Entrada inválida/);
});

test("pedido é idempotente: reimportar não baixa estoque de novo; cancelar devolve", () => {
  const p = setup();
  const order = {
    marketplace: "mercadolivre", account_id: null, external_id: "2000001", status: "paid", buyer: "JOAO", total_cents: 19990, fee_cents: 2400, shipping_cents: 0,
    ordered_at: new Date().toISOString(), items: [{ external_item_id: "", sku: p.sku, title: "Fone", quantity: 1, unit_price_cents: 19990 }],
  };
  assert.equal(upsertOrder(order).created, true);
  assert.equal(upsertOrder(order).created, false);
  assert.equal(getProduct(p.id)!.stock, 4);
  upsertOrder({ ...order, status: "cancelled" });
  assert.equal(getProduct(p.id)!.stock, 5);
  upsertOrder({ ...order, status: "cancelled" });
  assert.equal(getProduct(p.id)!.stock, 5);
  assert.equal(salesSummary(7).orders, 0);
});

test("pedido pendente só baixa estoque quando é pago", () => {
  const p = setup();
  const order = { marketplace: "mercadolivre", account_id: null, external_id: "3", status: "pending", buyer: "", total_cents: 100, fee_cents: 0, shipping_cents: 0, ordered_at: new Date().toISOString(), items: [{ external_item_id: "", sku: p.sku, title: "Fone", quantity: 2, unit_price_cents: 50 }] };
  upsertOrder(order);
  assert.equal(getProduct(p.id)!.stock, 5);
  upsertOrder({ ...order, status: "paid" });
  assert.equal(getProduct(p.id)!.stock, 3);
});

test("estoque zerado pausa o anúncio e a reposição reativa", async () => {
  const p = setup();
  await runTool("save_listing_draft", { product_id: p.id, marketplace: "simulador", category_id: "SIM-ELETRONICOS", listing_type: "classico" }, { actor: "agent" });
  await publishListing(1, "user");
  adjustStock(p.id, -5, "teste");
  await tick();
  assert.equal(getListing(1)!.status, "paused");
  adjustStock(p.id, 3, "reposição");
  await tick();
  assert.equal(getListing(1)!.status, "active");
});

test("evento de estoque baixo dispara o fluxo de aviso", async () => {
  const p = setup();
  adjustStock(p.id, -3, "teste");
  await tick();
  await tick();
  const wf = listWorkflows().find((w) => w.name.startsWith("Estoque baixo"))!;
  const runs = listRuns(wf.id);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].status, "ok");
  assert.ok(listActivity(10).some((a) => a.title === "Repor estoque" && a.message.includes("Fone Bluetooth X1 está com 2 un.")));
});

test("fluxo com condição segue só o ramo certo e o agente consegue criar fluxos", async () => {
  setup();
  const created = (await runTool(
    "save_workflow",
    {
      name: "Pedido grande", description: "", enabled: true,
      graph: {
        nodes: [
          { id: "t", type: "trigger.manual", label: "Início", position: { x: 0, y: 0 }, config: {} },
          { id: "c", type: "logic.condition", label: "Acima de 100?", position: { x: 300, y: 0 }, config: { left: "{{trigger.total}}", op: ">", right: "100" } },
          { id: "sim", type: "action.notify", label: "Grande", position: { x: 600, y: 0 }, config: { title: "Pedido grande", message: "R$ {{trigger.total}}" } },
          { id: "nao", type: "action.notify", label: "Pequeno", position: { x: 600, y: 200 }, config: { title: "Pedido pequeno", message: "" } },
        ],
        edges: [
          { id: "e1", source: "t", target: "c" },
          { id: "e2", source: "c", target: "sim", sourceHandle: "true" },
          { id: "e3", source: "c", target: "nao", sourceHandle: "false" },
        ],
      },
    },
    { actor: "agent" },
  )) as { id: number };
  const run = await runWorkflow(created.id, "manual", { total: 250 });
  assert.equal(run.status, "ok");
  assert.deepEqual(run.steps.map((s) => s.node), ["Início", "Acima de 100?", "Grande"]);
  const run2 = await runWorkflow(created.id, "manual", { total: 50 });
  assert.deepEqual(run2.steps.map((s) => s.node), ["Início", "Acima de 100?", "Pequeno"]);
});

test("grafo inválido é recusado com mensagem clara", () => {
  setup();
  const base = { name: "x", description: "", enabled: false };
  assert.throws(() => saveWorkflow({ ...base, graph: { nodes: [], edges: [] } }), /exatamente um gatilho/);
  assert.throws(
    () => saveWorkflow({ ...base, graph: { nodes: [{ id: "t", type: "trigger.cron", label: "t", position: { x: 0, y: 0 }, config: { cron: "nada" } }], edges: [] } }),
    /cron inválida/,
  );
});

test("agendamento roda uma vez quando o horário passa e não repete no mesmo minuto", async () => {
  setup();
  const wf = saveWorkflow({
    name: "cron", description: "", enabled: true,
    graph: { nodes: [{ id: "t", type: "trigger.cron", label: "t", position: { x: 0, y: 0 }, config: { cron: "*/5 * * * *" } }, { id: "n", type: "action.notify", label: "n", position: { x: 1, y: 0 }, config: { title: "tique", message: "" } }], edges: [{ id: "e", source: "t", target: "n" }] },
  });
  db().prepare("UPDATE workflows SET enabled = 0 WHERE id != ?").run(wf.id);
  await runDueCronWorkflows(new Date());
  assert.equal(listRuns(wf.id).length, 0);
  const later = new Date(Date.now() + 6 * 60_000);
  await runDueCronWorkflows(later);
  await runDueCronWorkflows(later);
  assert.equal(listRuns(wf.id).length, 1);
});

test("modelos e condições", () => {
  const scope = { trigger: { product: { id: 7, name: "Fone" } }, nodes: { a: { ok: true } } };
  assert.equal(render("{{trigger.product.id}}", scope), 7);
  assert.equal(render("Produto {{trigger.product.name}}!", scope), "Produto Fone!");
  assert.deepEqual(render({ x: ["{{nodes.a.ok}}"] }, scope), { x: [true] });
  assert.equal(evalCondition("10", ">", "9"), true);
  assert.equal(evalCondition("abc", "==", "abc"), true);
  assert.equal(evalCondition("", "vazio", ""), true);
  assert.equal(evalCondition("Fone Bluetooth", "contém", "blue"), true);
});
