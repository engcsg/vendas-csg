import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, test } from "node:test";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "vendas-test-"));
process.env.DB_FILE = ":memory:";
process.env.MELI_APP_ID = "123";
process.env.MELI_CLIENT_SECRET = "segredo";

import { resetDbForTests } from "../src/lib/db";
import { meliAuthUrl, mercadolivre, newPkce } from "../src/lib/marketplaces/mercadolivre";
import { getAccount, upsertAccount } from "../src/lib/store";

type Call = { url: string; method: string; body: string };
const realFetch = globalThis.fetch;

/** Troca o fetch por um Mercado Livre de mentira e devolve as chamadas feitas. */
function fakeMeli(handler: (c: Call) => unknown): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), method: init?.method ?? "GET", body: init?.body ? String(init.body) : "" };
    calls.push(call);
    await new Promise((r) => setTimeout(r, 5));
    return new Response(JSON.stringify(handler(call) ?? {}), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return calls;
}

function account(expiresAt: number) {
  const a = upsertAccount({
    marketplace: "mercadolivre",
    nickname: "LOJA",
    external_user_id: "999",
    access_token: "velho",
    refresh_token: "refresh-1",
    expires_at: expiresAt,
    meta: {},
  });
  return getAccount(a.id)!;
}

beforeEach(() => {
  resetDbForTests();
  globalThis.fetch = realFetch;
});

test("o link de autorização leva o desafio PKCE do verificador", () => {
  const { verifier, challenge } = newPkce();
  const url = new URL(meliAuthUrl("abc", challenge));
  assert.equal(url.origin + url.pathname, "https://auth.mercadolivre.com.br/authorization");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), challenge);
  assert.notEqual(challenge, verifier);
  assert.equal(url.searchParams.get("state"), "abc");
});

test("chamadas simultâneas com token vencido renovam uma única vez", async () => {
  const acc = account(Date.now() - 1000);
  const calls = fakeMeli((c) =>
    c.url.endsWith("/oauth/token")
      ? { access_token: "novo", refresh_token: "refresh-2", expires_in: 21600, user_id: 999 }
      : { id: 1, status: "paid", date_created: "2026-12-01T10:00:00.000-03:00", total_amount: 10, order_items: [] },
  );
  await Promise.all([mercadolivre.fetchOrder!(acc, "1"), mercadolivre.fetchOrder!({ ...acc }, "2"), mercadolivre.fetchOrder!({ ...acc }, "3")]);
  const refreshes = calls.filter((c) => c.url.endsWith("/oauth/token"));
  assert.equal(refreshes.length, 1);
  assert.match(refreshes[0].body, /grant_type=refresh_token/);
  assert.match(refreshes[0].body, /refresh_token=refresh-1/);
  assert.equal(getAccount(acc.id)!.refresh_token, "refresh-2");
});

test("uma cópia antiga da conta usa o token que já foi renovado", async () => {
  const stale = account(Date.now() - 1000);
  const calls = fakeMeli((c) =>
    c.url.endsWith("/oauth/token") ? { access_token: "novo", refresh_token: "refresh-2", expires_in: 21600, user_id: 999 } : { id: 1, status: "paid", order_items: [] },
  );
  await mercadolivre.fetchOrder!({ ...stale }, "1");
  await mercadolivre.fetchOrder!({ ...stale }, "2");
  assert.equal(calls.filter((c) => c.url.endsWith("/oauth/token")).length, 1);
});

test("reativar manda o estoque antes do status", async () => {
  const acc = account(Date.now() + 3600_000);
  const calls = fakeMeli(() => ({}));
  await mercadolivre.update(acc, "MLB1", { stock: 5, status: "active" });
  assert.deepEqual(
    calls.map((c) => [c.method, c.url.replace("https://api.mercadolibre.com", ""), c.body]),
    [
      ["PUT", "/items/MLB1", '{"available_quantity":5}'],
      ["PUT", "/items/MLB1", '{"status":"active"}'],
    ],
  );
});

test("pedido parcialmente pago fica pendente e cancelado vira cancelado", async () => {
  const acc = account(Date.now() + 3600_000);
  const order = (status: string) => ({
    id: 77,
    status,
    date_created: "2026-12-01T10:00:00.000-03:00",
    total_amount: 199.9,
    buyer: { nickname: "COMPRADOR" },
    order_items: [{ item: { id: "MLB1", title: "Fone", seller_sku: "SKU-1" }, quantity: 2, unit_price: 99.95, sale_fee: 12 }],
  });
  fakeMeli(() => order("partially_paid"));
  const pending = await mercadolivre.fetchOrder!(acc, "77");
  assert.equal(pending!.status, "pending");
  assert.equal(pending!.total_cents, 19990);
  assert.equal(pending!.fee_cents, 2400);
  assert.equal(pending!.items[0].sku, "SKU-1");
  fakeMeli(() => order("cancelled"));
  assert.equal((await mercadolivre.fetchOrder!(acc, "77"))!.status, "cancelled");
});

test("importa anúncios existentes: busca ativos e pausados e lê em lotes", async () => {
  const acc = account(Date.now() + 3600_000);
  const item = (id: string, extra: object = {}) => ({
    code: 200,
    body: {
      id,
      title: `Produto ${id}`,
      permalink: `https://produto.mercadolivre.com.br/${id}`,
      status: "active",
      category_id: "MLB1",
      listing_type_id: "gold_special",
      price: 59.9,
      available_quantity: 7,
      condition: "new",
      attributes: [
        { id: "BRAND", name: "Marca", value_name: "Acme" },
        { id: "SELLER_SKU", value_name: `SKU-${id}` },
        { id: "GTIN", value_name: "789" },
        { id: "COLOR", value_name: null },
      ],
      sale_terms: [{ id: "WARRANTY_TIME", value_name: "90 dias" }],
      pictures: [{ secure_url: "https://http2.mlstatic.com/a.jpg" }],
      ...extra,
    },
  });
  const calls = fakeMeli((c) => {
    const url = new URL(c.url);
    if (url.pathname.endsWith("/items/search")) {
      if (url.searchParams.get("scroll_id")) return { results: [] };
      return url.searchParams.get("status") === "active" ? { results: ["MLB1", "MLB2"], scroll_id: "s1" } : { results: ["MLB3"], scroll_id: "s2" };
    }
    if (url.pathname === "/items") return [item("MLB1"), item("MLB2", { variations: [{ id: 1 }] }), item("MLB3", { status: "paused", available_quantity: 0 })];
    return {};
  });
  const rows = await mercadolivre.listRemoteListings!(acc);
  assert.equal(calls.filter((c) => c.url.includes("/users/999/items/search")).length, 4);
  assert.match(calls.find((c) => c.url.includes("/items?ids="))!.url, /ids=MLB1,MLB2,MLB3/);
  assert.deepEqual(
    rows.map((r) => [r.external_id, r.status, r.sku, r.stock, r.has_variations]),
    [
      ["MLB1", "active", "SKU-MLB1", 7, false],
      ["MLB2", "active", "SKU-MLB2", 7, true],
      ["MLB3", "paused", "SKU-MLB3", 0, false],
    ],
  );
  assert.equal(rows[0].price_cents, 5990);
  assert.equal(rows[0].gtin, "789");
  assert.equal(rows[0].warranty, "90 dias");
  assert.deepEqual(rows[0].attributes, [{ id: "BRAND", name: "Marca", value: "Acme" }]);
  assert.deepEqual(rows[0].picture_urls, ["https://http2.mlstatic.com/a.jpg"]);
});
