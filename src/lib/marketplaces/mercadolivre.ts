import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { getAccount, setAccountStatus, updateAccountTokens, type OrderInput } from "../store";
import type { Account } from "../types";
import { MarketplaceError, type MarketplaceAdapter, type PublishPayload, type RemoteListing } from "./types";

const API = "https://api.mercadolibre.com";
const AUTH = "https://auth.mercadolivre.com.br/authorization";
const SITE = "MLB";

export function meliRedirectUri() {
  return `${config.appUrl}/api/oauth/mercadolivre/callback`;
}

/** Par PKCE (S256). O Mercado Livre exige quando o aplicativo tem PKCE ligado e aceita nos demais. */
export function newPkce() {
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function meliAuthUrl(state: string, codeChallenge: string) {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: config.meliAppId,
    redirect_uri: meliRedirectUri(),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  return `${AUTH}?${q}`;
}

type TokenResponse = { access_token: string; refresh_token: string; expires_in: number; user_id: number };

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ client_id: config.meliAppId, client_secret: config.meliClientSecret, ...params }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new MarketplaceError(`Mercado Livre recusou a autenticação: ${body.message || res.status}`, res.status, body);
  return body as TokenResponse;
}

export function exchangeCode(code: string, codeVerifier: string) {
  return tokenRequest({ grant_type: "authorization_code", code, redirect_uri: meliRedirectUri(), code_verifier: codeVerifier });
}

/**
 * O refresh token do Mercado Livre vale uma única vez: cada renovação devolve
 * outro. Por isso só uma renovação roda por conta de cada vez, e ela parte
 * sempre dos tokens que estão no banco.
 */
const refreshing = new Map<number, Promise<string>>();

async function accessToken(account: Account): Promise<string> {
  const stored = getAccount(account.id);
  if (stored) {
    account.access_token = stored.access_token;
    account.refresh_token = stored.refresh_token;
    account.expires_at = stored.expires_at;
  }
  if (account.expires_at - 300_000 > Date.now()) return account.access_token;
  let pending = refreshing.get(account.id);
  if (!pending) {
    pending = refreshToken(account).finally(() => refreshing.delete(account.id));
    refreshing.set(account.id, pending);
  }
  return pending;
}

async function refreshToken(account: Account): Promise<string> {
  try {
    const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: account.refresh_token });
    const expiresAt = Date.now() + t.expires_in * 1000;
    updateAccountTokens(account.id, t.access_token, t.refresh_token, expiresAt);
    account.access_token = t.access_token;
    account.refresh_token = t.refresh_token;
    account.expires_at = expiresAt;
    return t.access_token;
  } catch (err) {
    setAccountStatus(account.id, "expired");
    throw new MarketplaceError(
      "A conexão com o Mercado Livre expirou. Reconecte a conta em Configurações.",
      401,
      err instanceof MarketplaceError ? err.details : undefined,
    );
  }
}

function describeError(body: unknown, status: number): string {
  const b = (body ?? {}) as { message?: string; error?: string; cause?: Array<{ message?: string; code?: string; type?: string }> };
  const causes = (b.cause ?? [])
    .filter((c) => c.type !== "warning")
    .map((c) => c.message || c.code)
    .filter(Boolean);
  return [b.message || b.error || `HTTP ${status}`, ...causes].join(" | ");
}

export async function meli<T = unknown>(account: Account, method: string, pathname: string, body?: unknown): Promise<T> {
  const token = await accessToken(account);
  const isForm = body instanceof FormData;
  const res = await fetch(`${API}${pathname}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      ...(body && !isForm ? { "content-type": "application/json" } : {}),
    },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new MarketplaceError(`Mercado Livre: ${describeError(data, res.status)}`, res.status, data);
  return data as T;
}

export async function meliMe(accessTokenValue: string) {
  const res = await fetch(`${API}/users/me`, { headers: { authorization: `Bearer ${accessTokenValue}` } });
  const data = await res.json();
  if (!res.ok) throw new MarketplaceError(`Mercado Livre: ${describeError(data, res.status)}`, res.status, data);
  return data as { id: number; nickname: string; tags?: string[]; site_id?: string };
}

async function uploadPictures(account: Account, files: string[]): Promise<Array<{ id: string }>> {
  const out: Array<{ id: string }> = [];
  for (const file of files.slice(0, 10)) {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(fs.readFileSync(file))]), path.basename(file));
    const pic = await meli<{ id: string }>(account, "POST", "/pictures/items/upload", form);
    out.push({ id: pic.id });
  }
  return out;
}

function warrantyTerms(warranty: string) {
  if (!warranty.trim()) return [{ id: "WARRANTY_TYPE", value_name: "Sem garantia" }];
  return [
    { id: "WARRANTY_TYPE", value_name: "Garantia do vendedor" },
    { id: "WARRANTY_TIME", value_name: warranty.trim() },
  ];
}

function usesFamilyName(account: Account): boolean {
  try {
    const tags = (JSON.parse(account.meta_json).tags ?? []) as string[];
    return tags.includes("user_product_seller");
  } catch {
    return false;
  }
}

async function buildItem(account: Account, p: PublishPayload, familyName: boolean) {
  const attrs = new Map(p.attributes.filter((a) => a.value.trim()).map((a) => [a.id, a.value.trim()]));
  if (p.sku) attrs.set("SELLER_SKU", p.sku);
  if (p.gtin && !attrs.has("GTIN")) attrs.set("GTIN", p.gtin);
  return {
    ...(familyName ? { family_name: p.title } : { title: p.title }),
    category_id: p.category_id,
    price: p.price_cents / 100,
    currency_id: "BRL",
    available_quantity: p.stock,
    buying_mode: "buy_it_now",
    condition: p.condition,
    listing_type_id: p.listing_type || "gold_special",
    pictures: await uploadPictures(account, p.image_files),
    attributes: [...attrs].map(([id, value_name]) => ({ id, value_name })),
    sale_terms: warrantyTerms(p.warranty),
    shipping: { mode: "me2", local_pick_up: false },
  };
}

/** Contas no modelo "User Products" exigem family_name no lugar de title; a API avisa qual dos dois quer. */
function wantsOtherTitleField(err: unknown): boolean {
  if (!(err instanceof MarketplaceError) || err.status !== 400) return false;
  const text = JSON.stringify(err.details ?? "").toLowerCase();
  return text.includes("family_name") || text.includes("invalid_fields");
}

type MeliOrder = {
  id: number;
  status: string;
  date_created: string;
  total_amount: number;
  buyer?: { nickname?: string; first_name?: string };
  order_items?: Array<{
    item?: { id?: string; title?: string; seller_sku?: string | null };
    quantity?: number;
    unit_price?: number;
    sale_fee?: number;
  }>;
};

const ORDER_STATUS: Record<string, string> = { paid: "paid", cancelled: "cancelled", invalid: "cancelled" };

function mapOrder(account: Account, o: MeliOrder): OrderInput {
  const items = o.order_items ?? [];
  return {
    marketplace: "mercadolivre",
    account_id: account.id,
    external_id: String(o.id),
    status: ORDER_STATUS[o.status] ?? "pending",
    buyer: o.buyer?.nickname || o.buyer?.first_name || "",
    total_cents: Math.round((o.total_amount ?? 0) * 100),
    fee_cents: Math.round(items.reduce((s, i) => s + (i.sale_fee ?? 0) * (i.quantity ?? 1), 0) * 100),
    shipping_cents: 0,
    ordered_at: o.date_created,
    raw: o,
    items: items.map((i) => ({
      external_item_id: i.item?.id ?? "",
      sku: i.item?.seller_sku ?? "",
      title: i.item?.title ?? "",
      quantity: i.quantity ?? 1,
      unit_price_cents: Math.round((i.unit_price ?? 0) * 100),
    })),
  };
}

type MeliItem = {
  id: string;
  title?: string;
  family_name?: string;
  permalink?: string;
  status?: string;
  category_id?: string;
  listing_type_id?: string;
  price?: number;
  available_quantity?: number;
  condition?: string;
  seller_custom_field?: string | null;
  attributes?: Array<{ id: string; name?: string; value_name?: string | null }>;
  sale_terms?: Array<{ id: string; value_name?: string | null }>;
  pictures?: Array<{ secure_url?: string; url?: string }>;
  variations?: unknown[];
};

function mapItem(i: MeliItem): RemoteListing {
  const attrs = (i.attributes ?? []).filter((a) => a.value_name);
  const attr = (id: string) => attrs.find((a) => a.id === id)?.value_name ?? "";
  const term = (id: string) => i.sale_terms?.find((t) => t.id === id)?.value_name ?? "";
  return {
    external_id: i.id,
    title: i.title || i.family_name || "",
    permalink: i.permalink ?? "",
    status: i.status === "active" ? "active" : i.status === "paused" ? "paused" : "closed",
    category_id: i.category_id ?? "",
    listing_type: i.listing_type_id ?? "",
    price_cents: Math.round((i.price ?? 0) * 100),
    stock: i.available_quantity ?? 0,
    sku: attr("SELLER_SKU") || i.seller_custom_field || "",
    condition: i.condition === "used" ? "used" : "new",
    gtin: attr("GTIN"),
    warranty: term("WARRANTY_TIME"),
    attributes: attrs.filter((a) => a.id !== "SELLER_SKU" && a.id !== "GTIN").map((a) => ({ id: a.id, name: a.name, value: a.value_name! })),
    picture_urls: (i.pictures ?? []).map((p) => p.secure_url || p.url || "").filter(Boolean),
    has_variations: (i.variations?.length ?? 0) > 0,
  };
}

export const mercadolivre: MarketplaceAdapter = {
  id: "mercadolivre",
  name: "Mercado Livre",
  listingTypes: [
    { id: "gold_special", name: "Clássico" },
    { id: "gold_pro", name: "Premium" },
    { id: "free", name: "Grátis" },
  ],

  async predictCategory(account, title) {
    const q = new URLSearchParams({ limit: "5", q: title });
    const rows = await meli<Array<{ category_id: string; category_name: string; domain_name?: string }>>(
      account,
      "GET",
      `/sites/${SITE}/domain_discovery/search?${q}`,
    );
    return rows.map((r) => ({ category_id: r.category_id, category_name: r.category_name, domain_name: r.domain_name }));
  },

  async getCategoryInfo(account, categoryId) {
    const id = encodeURIComponent(categoryId);
    const [cat, attrs] = await Promise.all([
      meli<{ id: string; name: string; settings?: { max_title_length?: number } }>(account, "GET", `/categories/${id}`),
      meli<
        Array<{
          id: string;
          name: string;
          value_type: string;
          hint?: string;
          tags?: Record<string, boolean>;
          values?: Array<{ name: string }>;
        }>
      >(account, "GET", `/categories/${id}/attributes`),
    ]);
    return {
      id: cat.id,
      name: cat.name,
      max_title_length: cat.settings?.max_title_length ?? 60,
      attributes: attrs
        .filter((a) => !a.tags?.hidden && !a.tags?.read_only)
        .map((a) => ({
          id: a.id,
          name: a.name,
          required: Boolean(a.tags?.required || a.tags?.catalog_required || a.tags?.conditional_required),
          value_type: a.value_type,
          values: a.values?.slice(0, 40).map((v) => v.name),
          hint: a.hint,
        })),
    };
  },

  async validate(account, p) {
    const family = usesFamilyName(account);
    for (const useFamily of [family, !family]) {
      try {
        await meli(account, "POST", "/items/validate", await buildItem(account, p, useFamily));
        return { ok: true, errors: [] };
      } catch (err) {
        if (useFamily === family && wantsOtherTitleField(err)) continue;
        if (err instanceof MarketplaceError && err.status === 400) return { ok: false, errors: [err.message] };
        throw err;
      }
    }
    return { ok: false, errors: ["Não foi possível validar o anúncio."] };
  },

  async publish(account, p) {
    const family = usesFamilyName(account);
    let item: { id: string; permalink: string; status: string } | undefined;
    for (const useFamily of [family, !family]) {
      try {
        item = await meli(account, "POST", "/items", await buildItem(account, p, useFamily));
        break;
      } catch (err) {
        if (useFamily === family && wantsOtherTitleField(err)) continue;
        throw err;
      }
    }
    if (!item) throw new MarketplaceError("O Mercado Livre não aceitou o anúncio.");
    if (p.description.trim()) {
      await meli(account, "POST", `/items/${item.id}/description`, { plain_text: p.description });
    }
    return { external_id: item.id, permalink: item.permalink, status: item.status === "active" ? "active" : "paused" };
  },

  async update(account, externalId, u) {
    const body: Record<string, unknown> = {};
    if (u.stock !== undefined) body.available_quantity = u.stock;
    if (u.price_cents !== undefined) body.price = u.price_cents / 100;
    const url = `/items/${encodeURIComponent(externalId)}`;
    // Estoque e preço vão antes do status: um anúncio sem estoque não reativa.
    if (Object.keys(body).length) await meli(account, "PUT", url, body);
    if (u.status) await meli(account, "PUT", url, { status: u.status });
  },

  async fetchOrders(account, since) {
    const out: OrderInput[] = [];
    for (let offset = 0; offset < 500; offset += 50) {
      const q = new URLSearchParams({
        seller: account.external_user_id,
        "order.date_created.from": since.toISOString().replace("Z", "-00:00"),
        sort: "date_desc",
        limit: "50",
        offset: String(offset),
      });
      const page = await meli<{ results: MeliOrder[]; paging?: { total?: number } }>(account, "GET", `/orders/search?${q}`);
      out.push(...page.results.map((o) => mapOrder(account, o)));
      if (page.results.length < 50) break;
    }
    return out;
  },

  async listRemoteListings(account) {
    const ids: string[] = [];
    for (const status of ["active", "paused"]) {
      let scroll = "";
      // Modo "scan": percorre todos os anúncios da conta, sem o limite de 1000 da paginação comum.
      for (let page = 0; page < 200; page++) {
        const q = new URLSearchParams({ search_type: "scan", status, limit: "100" });
        if (scroll) q.set("scroll_id", scroll);
        const res = await meli<{ results?: string[]; scroll_id?: string }>(
          account,
          "GET",
          `/users/${encodeURIComponent(account.external_user_id)}/items/search?${q}`,
        );
        if (!res.results?.length) break;
        ids.push(...res.results);
        if (!res.scroll_id) break;
        scroll = res.scroll_id;
      }
    }
    const out: RemoteListing[] = [];
    const unique = [...new Set(ids)];
    for (let i = 0; i < unique.length; i += 20) {
      const rows = await meli<Array<{ code: number; body: MeliItem }>>(account, "GET", `/items?ids=${unique.slice(i, i + 20).join(",")}`);
      for (const r of rows) if (r.code === 200 && r.body?.id) out.push(mapItem(r.body));
    }
    return out;
  },

  async fetchRemoteDescription(account, externalId) {
    const d = await meli<{ plain_text?: string }>(account, "GET", `/items/${encodeURIComponent(externalId)}/description`);
    return d?.plain_text ?? "";
  },

  async fetchOrder(account, externalOrderId) {
    const o = await meli<MeliOrder>(account, "GET", `/orders/${encodeURIComponent(externalOrderId)}`);
    return o?.id ? mapOrder(account, o) : null;
  },
};
