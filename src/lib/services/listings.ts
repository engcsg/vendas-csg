import path from "node:path";
import { config } from "../config";
import { getSetting } from "../db";
import { emit, logActivity } from "../events";
import { connected, getAdapter, marketplaceName } from "../marketplaces";
import type { PublishPayload } from "../marketplaces/types";
import {
  getAccount,
  getListing,
  getProduct,
  listAccounts,
  listImages,
  listListings,
  setListingStatus,
  upsertOrder,
} from "../store";
import type { Attr, Listing, Review } from "../types";

export function uploadsDir() {
  return path.join(config.dataDir, "uploads");
}

export type Autonomy = "approval" | "auto";
export function autonomy(): Autonomy {
  return getSetting("autonomy", "approval") === "auto" ? "auto" : "approval";
}

function payloadFor(listing: Listing): PublishPayload {
  const product = getProduct(listing.product_id);
  if (!product) throw new Error("Produto do anúncio não encontrado.");
  const productAttrs = JSON.parse(product.attributes_json) as Attr[];
  const listingAttrs = JSON.parse(listing.attributes_json) as Attr[];
  const merged = new Map<string, Attr>();
  if (product.brand) merged.set("BRAND", { id: "BRAND", value: product.brand });
  if (product.model) merged.set("MODEL", { id: "MODEL", value: product.model });
  for (const a of [...productAttrs, ...listingAttrs]) if (a.id) merged.set(a.id, a);
  return {
    sku: product.sku,
    title: listing.title,
    description: listing.description,
    category_id: listing.category_id,
    listing_type: listing.listing_type,
    price_cents: listing.price_cents || product.price_cents,
    stock: product.stock,
    condition: product.condition,
    gtin: product.gtin,
    warranty: product.warranty,
    attributes: [...merged.values()],
    image_files: listImages(product.id).map((i) => path.join(uploadsDir(), i.file)),
  };
}

function requireListing(id: number): Listing {
  const l = getListing(id);
  if (!l) throw new Error(`Anúncio ${id} não encontrado.`);
  return l;
}

export async function validateListing(listingId: number) {
  const listing = requireListing(listingId);
  const { adapter, account } = connected(listing.marketplace);
  const local: string[] = [];
  if (!listing.category_id) local.push("Categoria não definida.");
  if (!listing.title.trim()) local.push("Título vazio.");
  if (local.length) return { ok: false, errors: local };
  return adapter.validate(account, payloadFor(listing));
}

export function approveListing(listingId: number) {
  const listing = requireListing(listingId);
  if (["active", "paused", "publishing"].includes(listing.status)) return;
  setListingStatus(listingId, "approved", { approved_at: new Date().toISOString() });
}

/**
 * Publica o anúncio. O usuário pode publicar quando quiser; o agente só
 * publica se o anúncio foi aprovado por uma pessoa ou, no modo automático,
 * se a revisão da IA aprovou sem bloqueios.
 */
export async function publishListing(listingId: number, actor: "user" | "agent") {
  const listing = requireListing(listingId);
  if (listing.external_id && ["active", "paused"].includes(listing.status)) {
    throw new Error("Este anúncio já está publicado.");
  }
  if (listing.status === "publishing") throw new Error("Este anúncio já está sendo publicado.");
  if (actor === "agent" && !listing.approved_at) {
    const review = listing.review_json ? (JSON.parse(listing.review_json) as Review) : null;
    const clean = review?.verdict === "approved" && !review.issues.some((i) => i.severity === "blocker");
    if (autonomy() !== "auto") {
      return { published: false, waiting_human_approval: true, message: "O anúncio precisa de aprovação humana antes de publicar. Avise o usuário e pare aqui." };
    }
    if (!clean) {
      return { published: false, waiting_human_approval: false, message: "A revisão não aprovou o anúncio. Corrija os bloqueios e revise de novo antes de publicar." };
    }
  }
  const { adapter, account } = connected(listing.marketplace);
  setListingStatus(listingId, "publishing", { last_error: "" });
  try {
    const result = await adapter.publish(account, payloadFor(listing));
    setListingStatus(listingId, result.status, {
      external_id: result.external_id,
      permalink: result.permalink,
      account_id: account.id,
      published_at: new Date().toISOString(),
    });
    const product = getProduct(listing.product_id);
    logActivity("listing", `Anúncio publicado no ${adapter.name}`, listing.title, `/anuncios/${listingId}`);
    emit("listing.published", { listing: { id: listingId, marketplace: listing.marketplace, title: listing.title, external_id: result.external_id, permalink: result.permalink }, product: { id: product?.id, name: product?.name } });
    return { published: true, external_id: result.external_id, permalink: result.permalink, status: result.status };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setListingStatus(listingId, "error", { last_error: message });
    logActivity("listing", "Falha ao publicar anúncio", message, `/anuncios/${listingId}`);
    emit("listing.error", { listing: { id: listingId, marketplace: listing.marketplace, title: listing.title }, error: message });
    throw err;
  }
}

export async function changeListingState(listingId: number, status: "active" | "paused" | "closed") {
  const listing = requireListing(listingId);
  if (!listing.external_id) throw new Error("Este anúncio ainda não foi publicado.");
  const { adapter, account } = accountFor(listing);
  await adapter.update(account, listing.external_id, { status });
  setListingStatus(listingId, status, { last_error: "" });
  return { status };
}

function accountFor(listing: Listing) {
  const adapter = getAdapter(listing.marketplace);
  const account = (listing.account_id && getAccount(listing.account_id)) || listAccounts(listing.marketplace)[0];
  if (!account) throw new Error(`Nenhuma conta conectada no ${adapter.name}.`);
  return { adapter, account };
}

const AUTO_PAUSED = "Pausado automaticamente: sem estoque";

/** Leva o estoque atual do produto para todos os anúncios publicados dele. */
export async function syncStockToMarketplaces(productId: number) {
  const product = getProduct(productId);
  if (!product) return;
  for (const listing of listListings({ productId })) {
    if (!listing.external_id || !["active", "paused"].includes(listing.status)) continue;
    try {
      const { adapter, account } = accountFor(listing);
      if (product.stock <= 0) {
        if (listing.status === "active") {
          await adapter.update(account, listing.external_id, { status: "paused" });
          setListingStatus(listing.id, "paused", { last_error: AUTO_PAUSED });
        }
      } else if (listing.status === "paused" && listing.last_error === AUTO_PAUSED) {
        await adapter.update(account, listing.external_id, { stock: product.stock, status: "active" });
        setListingStatus(listing.id, "active", { last_error: "" });
      } else if (listing.status === "active") {
        await adapter.update(account, listing.external_id, { stock: product.stock });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setListingStatus(listing.id, listing.status, { last_error: `Falha ao sincronizar estoque: ${message}` });
      logActivity("listing", "Falha ao sincronizar estoque", `${listing.title}: ${message}`, `/anuncios/${listing.id}`);
    }
  }
}

/** Importa pedidos dos marketplaces conectados. Retorna quantos são novos. */
export async function syncOrders(marketplace?: string, days = 7) {
  const since = new Date(Date.now() - days * 86400_000);
  const results: Array<{ marketplace: string; account: string; fetched: number; created: number; error?: string }> = [];
  for (const account of listAccounts(marketplace)) {
    if (account.status !== "connected") continue;
    const adapter = getAdapter(account.marketplace);
    try {
      const orders = await adapter.fetchOrders(account, since);
      let created = 0;
      for (const o of orders) if (upsertOrder(o).created) created++;
      results.push({ marketplace: account.marketplace, account: account.nickname, fetched: orders.length, created });
    } catch (err) {
      results.push({ marketplace: account.marketplace, account: account.nickname, fetched: 0, created: 0, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return results;
}

/** Só no simulador: cria um pedido pago para testar baixa de estoque, painel e fluxos. */
export function simulateSale(listingId: number, quantity = 1) {
  const listing = requireListing(listingId);
  if (listing.marketplace !== "simulador") throw new Error("Só é possível simular vendas em anúncios do Simulador.");
  if (listing.status !== "active") throw new Error("O anúncio precisa estar ativo.");
  const product = getProduct(listing.product_id)!;
  if (product.stock < quantity) throw new Error("Estoque insuficiente.");
  const total = listing.price_cents * quantity;
  return upsertOrder({
    marketplace: "simulador",
    account_id: listing.account_id,
    external_id: `PED${Date.now()}`,
    status: "paid",
    buyer: "Comprador de teste",
    total_cents: total,
    fee_cents: Math.round(total * 0.12),
    shipping_cents: 0,
    ordered_at: new Date().toISOString(),
    items: [{ external_item_id: listing.external_id, sku: product.sku, title: listing.title, quantity, unit_price_cents: listing.price_cents }],
  }).order;
}

export { marketplaceName };
