import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, test } from "node:test";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "vendas-test-"));
process.env.DB_FILE = ":memory:";

import { db, resetDbForTests } from "../src/lib/db";
import { importListings } from "../src/lib/services/import";
import { simulateSale } from "../src/lib/services/listings";
import { createProduct, getListingByExternalId, getProduct, getProductBySku, listListings, listProducts, saveListingDraft, upsertAccount } from "../src/lib/store";
import { listRuns, listWorkflows } from "../src/lib/workflows/engine";

const tick = () => new Promise((r) => setTimeout(r, 40));
const sim = () => upsertAccount({ marketplace: "simulador", nickname: "Loja de teste", external_user_id: "sim", access_token: "", refresh_token: "", expires_at: 0, meta: {} });

beforeEach(() => resetDbForTests());

test("importa os anúncios da conta, cria produtos e ignora o que não dá para controlar", async () => {
  const acc = sim();
  const r = await importListings(acc.id);
  assert.equal(r.total, 3);
  assert.equal(r.imported, 2);
  assert.equal(r.linked, 0);
  assert.equal(r.skipped.length, 1);
  assert.match(r.skipped[0].reason, /variações/);

  const lum = getProductBySku("LOJA-LUM-01")!;
  assert.equal(lum.name, "Luminária de Mesa LED Articulada");
  assert.equal(lum.stock, 14);
  assert.equal(lum.price_cents, 12990);
  assert.equal(lum.brand, "Lumi");
  const l1 = getListingByExternalId("simulador", "SIM-LOJA-001")!;
  assert.equal(l1.status, "active");
  assert.equal(l1.product_id, lum.id);
  assert.equal(l1.account_id, acc.id);

  // Sem SKU no anúncio: o app gera um.
  const l2 = getListingByExternalId("simulador", "SIM-LOJA-002")!;
  assert.equal(l2.status, "paused");
  assert.match(getProduct(l2.product_id)!.sku, /\S/);

  // O movimento de estoque fica registrado, com a origem.
  const mov = db().prepare("SELECT reason, ref, balance FROM stock_movements WHERE product_id = ?").all(lum.id) as Array<{ reason: string; ref: string; balance: number }>;
  assert.deepEqual(mov, [{ reason: "Estoque importado do anúncio", ref: "SIM-LOJA-001", balance: 14 }]);

  // A descrição chega em seguida, em segundo plano.
  await tick();
  assert.match(getProduct(lum.id)!.description, /SIM-LOJA-001/);
  assert.match(getListingByExternalId("simulador", "SIM-LOJA-001")!.description, /SIM-LOJA-001/);
});

test("rodar a importação de novo não duplica nada", async () => {
  const acc = sim();
  await importListings(acc.id);
  const again = await importListings(acc.id);
  assert.equal(again.imported, 0);
  assert.equal(again.already, 2);
  assert.equal(listProducts().length, 2);
  assert.equal(listListings().length, 2);
});

test("SKU igual ao de um produto do app só vincula e mantém o estoque do app", async () => {
  const acc = sim();
  const mine = createProduct({ name: "Luminária (meu cadastro)", sku: "LOJA-LUM-01", stock: 3, price_cents: 10000 });
  const r = await importListings(acc.id);
  assert.equal(r.linked, 1);
  assert.equal(r.imported, 1);
  assert.equal(getProduct(mine.id)!.stock, 3);
  assert.equal(getProduct(mine.id)!.name, "Luminária (meu cadastro)");
  assert.equal(getListingByExternalId("simulador", "SIM-LOJA-001")!.product_id, mine.id);
});

test("produto que já tem anúncio no marketplace não recebe um segundo", async () => {
  const acc = sim();
  const mine = createProduct({ name: "Luminária", sku: "LOJA-LUM-01", stock: 3 });
  saveListingDraft(mine.id, "simulador", { title: "Rascunho" });
  const r = await importListings(acc.id);
  assert.equal(r.linked, 0);
  assert.match(r.skipped.map((s) => s.reason).join(" "), /já tem outro anúncio/);
  assert.equal(getListingByExternalId("simulador", "SIM-LOJA-001"), undefined);
});

test("importar não dispara o fluxo de produto novo", async () => {
  await tick(); // deixa passar os eventos que os testes anteriores ainda tinham na fila
  resetDbForTests();
  const wf = listWorkflows().find((w) => w.graph_json.includes("product.created"))!;
  db().prepare("UPDATE workflows SET enabled = 1 WHERE id = ?").run(wf.id);
  const acc = sim();
  await importListings(acc.id);
  await tick();
  assert.equal(listRuns(wf.id).length, 0);
});

test("venda de um anúncio importado baixa o estoque do produto criado", async () => {
  const acc = sim();
  await importListings(acc.id);
  const l = getListingByExternalId("simulador", "SIM-LOJA-001")!;
  simulateSale(l.id, 2);
  assert.equal(getProduct(l.product_id)!.stock, 12);
});
