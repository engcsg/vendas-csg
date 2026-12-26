import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { logActivity } from "../events";
import { getAdapter, marketplaceName } from "../marketplaces";
import type { RemoteListing } from "../marketplaces/types";
import {
  addImage,
  createImportedListing,
  createImportedProduct,
  getAccount,
  getListingByExternalId,
  getListingFor,
  getProductBySku,
  setListingDescription,
  setProductDescription,
} from "../store";
import type { Account } from "../types";
import { uploadsDir } from "./listings";

export type ImportResult = {
  marketplace: string;
  total: number;
  imported: number;
  linked: number;
  already: number;
  skipped: Array<{ external_id: string; title: string; reason: string }>;
};

type Pending = { remote: RemoteListing; productId: number; listingId: number; newProduct: boolean };

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const MAX_IMAGES = 6;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/**
 * Traz para o app os anúncios que já existem na conta do marketplace.
 * Disparada pelo usuário (ou pelo agente a pedido dele), nunca sozinha.
 *
 * Para cada anúncio ativo ou pausado:
 * - se já está no app, não mexe;
 * - se o SKU bate com um produto do app que ainda não tem anúncio nesse
 *   marketplace, só vincula (o estoque do app continua valendo);
 * - senão cria o produto com os dados do anúncio e o estoque que está lá.
 *
 * Pode rodar de novo sem duplicar nada.
 */
export async function importListings(accountId: number): Promise<ImportResult> {
  const account = getAccount(accountId);
  if (!account || account.status !== "connected") throw new Error("Conta não encontrada ou desconectada.");
  const adapter = getAdapter(account.marketplace);
  if (!adapter.listRemoteListings) throw new Error(`${adapter.name} ainda não permite importar anúncios.`);

  const remotes = await adapter.listRemoteListings(account);
  const result: ImportResult = { marketplace: account.marketplace, total: remotes.length, imported: 0, linked: 0, already: 0, skipped: [] };
  const pending: Pending[] = [];
  const skip = (r: RemoteListing, reason: string) => result.skipped.push({ external_id: r.external_id, title: r.title, reason });

  for (const r of remotes) {
    if (getListingByExternalId(account.marketplace, r.external_id)) {
      result.already++;
      continue;
    }
    if (r.status === "closed") {
      skip(r, "Anúncio encerrado.");
      continue;
    }
    if (r.has_variations) {
      skip(r, "Tem variações (cor, tamanho). O app ainda controla um estoque só por produto.");
      continue;
    }
    if (!r.title.trim()) {
      skip(r, "Anúncio sem título.");
      continue;
    }
    const listingData = {
      marketplace: account.marketplace,
      external_id: r.external_id,
      permalink: r.permalink,
      status: r.status,
      title: r.title,
      category_id: r.category_id,
      listing_type: r.listing_type,
      price_cents: r.price_cents,
      attributes: r.attributes,
    };
    const existing = r.sku ? getProductBySku(r.sku) : undefined;
    if (existing) {
      if (getListingFor(existing.id, account.marketplace)) {
        skip(r, `O produto ${existing.sku} já tem outro anúncio neste marketplace.`);
        continue;
      }
      const listing = createImportedListing(existing.id, account.id, listingData);
      pending.push({ remote: r, productId: existing.id, listingId: listing.id, newProduct: false });
      result.linked++;
      continue;
    }
    const attr = (id: string) => r.attributes.find((a) => a.id === id)?.value ?? "";
    const product = createImportedProduct(
      {
        sku: r.sku || undefined,
        name: r.title,
        brand: attr("BRAND"),
        model: attr("MODEL"),
        condition: r.condition,
        gtin: r.gtin,
        warranty: r.warranty,
        price_cents: r.price_cents,
        stock: r.stock,
        attributes: r.attributes.filter((a) => a.id !== "BRAND" && a.id !== "MODEL"),
      },
      r.external_id,
    );
    const listing = createImportedListing(product.id, account.id, listingData);
    pending.push({ remote: r, productId: product.id, listingId: listing.id, newProduct: true });
    result.imported++;
  }

  const name = marketplaceName(account.marketplace);
  logActivity("listing", `Anúncios importados do ${name}`, summarize(result), "/anuncios");
  // Descrições e fotos custam várias chamadas por anúncio: chegam em seguida, sem prender a tela.
  if (pending.length) setImmediate(() => void enrich(account, pending));
  return result;
}

export function summarize(r: ImportResult): string {
  const parts = [`${r.imported} importado(s)`];
  if (r.linked) parts.push(`${r.linked} vinculado(s) a produtos que já existiam`);
  if (r.already) parts.push(`${r.already} já estava(m) no app`);
  if (r.skipped.length) parts.push(`${r.skipped.length} ignorado(s)`);
  return parts.join(", ") + ".";
}

async function enrich(account: Account, pending: Pending[]) {
  const adapter = getAdapter(account.marketplace);
  for (const p of pending) {
    try {
      const text = (await adapter.fetchRemoteDescription?.(account, p.remote.external_id)) ?? "";
      if (text) {
        setListingDescription(p.listingId, text);
        if (p.newProduct) setProductDescription(p.productId, text);
      }
      if (p.newProduct) {
        for (const url of p.remote.picture_urls.slice(0, MAX_IMAGES)) await saveImage(p.productId, url);
      }
    } catch (err) {
      console.error(`[importação] ${p.remote.external_id}:`, err);
    }
  }
}

async function saveImage(productId: number, url: string) {
  if (!url.startsWith("https://")) return;
  const res = await fetch(url);
  const ext = IMAGE_TYPES[(res.headers.get("content-type") ?? "").split(";")[0]];
  if (!res.ok || !ext) return;
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return;
  fs.mkdirSync(/* turbopackIgnore: true */ uploadsDir(), { recursive: true });
  const name = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(/* turbopackIgnore: true */ uploadsDir(), name), bytes);
  addImage(productId, name);
}
