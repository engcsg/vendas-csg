"use server";

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { startListingFlow } from "@/lib/ai/tasks";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { db, setSetting } from "@/lib/db";
import { parseMoney } from "@/lib/format";
import { MARKETPLACES } from "@/lib/marketplaces";
import { approveListing, changeListingState, publishListing, simulateSale, syncOrders, uploadsDir } from "@/lib/services/listings";
import { importListings, summarize } from "@/lib/services/import";
import {
  addImage,
  adjustStock,
  createProduct,
  deleteAccount,
  getListing,
  removeImage,
  saveListingDraft,
  updateProduct,
  upsertAccount,
  type ProductInput,
} from "@/lib/store";
import type { Attr } from "@/lib/types";
import { deleteWorkflow, runWorkflow, saveWorkflow, setWorkflowEnabled } from "@/lib/workflows/engine";
import type { FlowGraph } from "@/lib/workflows/types";

type Result = { ok: true; message?: string; redirect?: string } | { ok: false; error: string };

/** Toda action confere a sessão e devolve erro legível em vez de estourar na tela. */
async function act(fn: () => Promise<Omit<Extract<Result, { ok: true }>, "ok"> | void> | Omit<Extract<Result, { ok: true }>, "ok"> | void): Promise<Result> {
  if (!verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value)) return { ok: false, error: "Sessão expirada. Entre de novo." };
  try {
    const r = await fn();
    revalidatePath("/", "layout");
    return { ok: true, ...(r ?? {}) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Falha inesperada." };
  }
}

function parseAttrs(form: FormData): Attr[] {
  const ids = form.getAll("attr_id").map(String);
  const values = form.getAll("attr_value").map(String);
  return ids.map((id, i) => ({ id: id.trim().toUpperCase(), value: (values[i] ?? "").trim() })).filter((a) => a.id && a.value);
}

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };

async function saveImages(productId: number, files: File[]) {
  fs.mkdirSync(uploadsDir(), { recursive: true });
  for (const file of files) {
    if (!file.size) continue;
    const ext = IMAGE_TYPES[file.type];
    if (!ext) throw new Error(`"${file.name}" não é JPG, PNG ou WebP.`);
    if (file.size > 10 * 1024 * 1024) throw new Error(`"${file.name}" passa de 10 MB.`);
    const name = `${crypto.randomUUID()}${ext}`;
    fs.writeFileSync(path.join(/* turbopackIgnore: true */ uploadsDir(), name), Buffer.from(await file.arrayBuffer()));
    addImage(productId, name);
  }
}

function productFromForm(form: FormData): ProductInput {
  const s = (k: string) => String(form.get(k) ?? "").trim();
  const n = (k: string) => Number(s(k).replace(",", ".")) || 0;
  return {
    name: s("name"),
    sku: s("sku") || undefined,
    brand: s("brand"),
    model: s("model"),
    description: s("description"),
    condition: s("condition") === "used" ? "used" : "new",
    gtin: s("gtin"),
    cost_cents: parseMoney(form.get("cost")),
    price_cents: parseMoney(form.get("price")),
    stock: Math.max(0, Math.trunc(n("stock"))),
    min_stock: Math.max(0, Math.trunc(n("min_stock"))),
    weight_g: Math.max(0, Math.trunc(n("weight_g"))),
    length_cm: n("length_cm"),
    width_cm: n("width_cm"),
    height_cm: n("height_cm"),
    warranty: s("warranty"),
    attributes: parseAttrs(form),
  };
}

export async function saveProductAction(_prev: Result | null, form: FormData): Promise<Result> {
  return act(async () => {
    const id = Number(form.get("id") || 0);
    const input = productFromForm(form);
    if (input.price_cents! <= 0) throw new Error("Informe o preço de venda.");
    const product = id ? updateProduct(id, input) : createProduct(input);
    await saveImages(product.id, form.getAll("images").filter((f): f is File => f instanceof File));
    return id ? { message: "Produto salvo." } : { redirect: `/produtos/${product.id}` };
  });
}

export async function archiveProductAction(id: number, archived: boolean) {
  return act(() => {
    updateProduct(id, { status: archived ? "archived" : "active" });
    return { redirect: "/produtos" };
  });
}

export async function removeImageAction(imageId: number) {
  return act(() => {
    const img = removeImage(imageId);
    if (img) fs.rmSync(path.join(uploadsDir(), path.basename(img.file)), { force: true });
  });
}

export async function adjustStockAction(_prev: Result | null, form: FormData): Promise<Result> {
  return act(() => {
    const productId = Number(form.get("product_id"));
    const delta = Math.trunc(Number(form.get("delta")));
    if (!productId) throw new Error("Escolha o produto.");
    if (!delta) throw new Error("Informe a quantidade (use negativo para saída).");
    adjustStock(productId, delta, String(form.get("reason") || "Ajuste manual"));
    return { message: "Estoque atualizado." };
  });
}

export async function createListingAction(productId: number, marketplace: string) {
  return act(() => {
    if (!MARKETPLACES[marketplace]) throw new Error("Marketplace desconhecido.");
    const l = saveListingDraft(productId, marketplace, {});
    return { redirect: `/anuncios/${l.id}` };
  });
}

export async function saveListingAction(_prev: Result | null, form: FormData): Promise<Result> {
  return act(() => {
    const l = getListing(Number(form.get("id")));
    if (!l) throw new Error("Anúncio não encontrado.");
    const s = (k: string) => String(form.get(k) ?? "").trim();
    saveListingDraft(l.product_id, l.marketplace, {
      title: s("title"),
      description: s("description"),
      category_id: s("category_id"),
      category_name: s("category_name"),
      listing_type: s("listing_type"),
      price_cents: parseMoney(form.get("price")),
      attributes: parseAttrs(form),
    });
    return { message: "Rascunho salvo." };
  });
}

export async function startReviewAction(productId: number, marketplace: string, publish: boolean) {
  return act(() => {
    const r = startListingFlow(productId, marketplace, { publish });
    return { redirect: `/anuncios/${r.listing_id}` };
  });
}

export async function approveListingAction(listingId: number, publish: boolean) {
  return act(async () => {
    approveListing(listingId);
    if (publish) await publishListing(listingId, "user");
    return { message: publish ? "Anúncio publicado." : "Anúncio aprovado." };
  });
}

export async function publishListingAction(listingId: number) {
  return act(async () => {
    await publishListing(listingId, "user");
    return { message: "Anúncio publicado." };
  });
}

export async function listingStateAction(listingId: number, state: "active" | "paused" | "closed") {
  return act(async () => {
    await changeListingState(listingId, state);
  });
}

export async function simulateSaleAction(listingId: number) {
  return act(() => {
    simulateSale(listingId, 1);
    return { message: "Venda simulada. Veja em Pedidos." };
  });
}

export async function importListingsAction(accountId: number) {
  return act(async () => {
    const r = await importListings(accountId);
    if (!r.total) return { message: "Nenhum anúncio ativo ou pausado encontrado na conta." };
    const reasons = r.skipped.slice(0, 3).map((s) => `${s.title}: ${s.reason}`);
    return { message: [summarize(r), ...reasons].join(" ") };
  });
}

export async function syncOrdersAction() {
  return act(async () => {
    const results = await syncOrders();
    if (!results.length) throw new Error("Nenhuma conta de marketplace conectada.");
    const failed = results.filter((r) => r.error);
    if (failed.length) throw new Error(failed.map((f) => `${f.marketplace}: ${f.error}`).join(" "));
    return { message: `${results.reduce((s, r) => s + r.created, 0)} pedido(s) novo(s).` };
  });
}

export async function setAutonomyAction(mode: "approval" | "auto") {
  return act(() => setSetting("autonomy", mode));
}

export async function enableSimulatorAction() {
  return act(() => {
    upsertAccount({ marketplace: "simulador", nickname: "Loja de teste", external_user_id: "simulador", access_token: "", refresh_token: "", expires_at: 0 });
  });
}

export async function disconnectAccountAction(id: number) {
  return act(() => deleteAccount(id));
}

export async function createWorkflowAction() {
  return act(() => {
    const w = saveWorkflow({
      name: "Novo fluxo",
      description: "",
      enabled: false,
      graph: { nodes: [{ id: "gatilho", type: "trigger.manual", label: "Gatilho manual", position: { x: 80, y: 120 }, config: {} }], edges: [] },
    });
    return { redirect: `/fluxos/${w.id}` };
  });
}

export async function saveWorkflowAction(input: { id: number; name: string; description: string; enabled: boolean; graph: FlowGraph }) {
  return act(() => {
    saveWorkflow(input);
    return { message: "Fluxo salvo." };
  });
}

export async function toggleWorkflowAction(id: number, enabled: boolean) {
  return act(() => setWorkflowEnabled(id, enabled));
}

export async function deleteWorkflowAction(id: number) {
  return act(() => {
    deleteWorkflow(id);
    return { redirect: "/fluxos" };
  });
}

export async function runWorkflowAction(id: number) {
  return act(async () => {
    const r = await runWorkflow(id, "manual", {});
    if (r.status === "error") throw new Error(r.error);
    return { message: `Executado: ${r.steps.length} etapa(s).` };
  });
}

export async function deleteMemoryAction(key: string) {
  return act(() => {
    db().prepare("DELETE FROM agent_memory WHERE key = ?").run(key);
  });
}
