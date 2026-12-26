import { db } from "./db";
import { emit, logActivity } from "./events";
import type { Account, Attr, Listing, Order, OrderItem, Product, ProductImage, Review } from "./types";

// ---------- Produtos ----------

export type ProductInput = Partial<
  Pick<
    Product,
    | "sku"
    | "name"
    | "brand"
    | "model"
    | "description"
    | "condition"
    | "gtin"
    | "cost_cents"
    | "price_cents"
    | "min_stock"
    | "weight_g"
    | "length_cm"
    | "width_cm"
    | "height_cm"
    | "warranty"
    | "status"
  >
> & { attributes?: Attr[]; stock?: number };

const PRODUCT_COLS = [
  "sku",
  "name",
  "brand",
  "model",
  "description",
  "condition",
  "gtin",
  "cost_cents",
  "price_cents",
  "min_stock",
  "weight_g",
  "length_cm",
  "width_cm",
  "height_cm",
  "warranty",
  "status",
] as const;

export function listProducts(opts: { query?: string; status?: string } = {}): Product[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.status) {
    where.push("status = ?");
    params.push(opts.status);
  }
  if (opts.query) {
    where.push("(name LIKE ? OR sku LIKE ? OR brand LIKE ?)");
    const q = `%${opts.query}%`;
    params.push(q, q, q);
  }
  const sql = `SELECT * FROM products ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC`;
  return db().prepare(sql).all(...params) as Product[];
}

export function getProduct(id: number): Product | undefined {
  return db().prepare("SELECT * FROM products WHERE id = ?").get(id) as Product | undefined;
}

export function getProductBySku(sku: string): Product | undefined {
  return db().prepare("SELECT * FROM products WHERE sku = ?").get(sku) as Product | undefined;
}

export function nextSku(): string {
  const row = db().prepare("SELECT COALESCE(MAX(id), 0) + 1 AS n FROM products").get() as { n: number };
  return `SKU-${String(row.n).padStart(4, "0")}`;
}

export function createProduct(input: ProductInput): Product {
  if (!input.name?.trim()) throw new Error("O nome do produto é obrigatório.");
  const sku = input.sku?.trim() || nextSku();
  if (getProductBySku(sku)) throw new Error(`Já existe um produto com o SKU ${sku}.`);
  const data: Record<string, unknown> = { ...input, sku, attributes_json: JSON.stringify(input.attributes ?? []) };
  const cols = [...PRODUCT_COLS.filter((c) => data[c] !== undefined), "attributes_json"];
  const info = db()
    .prepare(`INSERT INTO products (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`)
    .run(...cols.map((c) => data[c]));
  const id = Number(info.lastInsertRowid);
  if (input.stock) adjustStock(id, input.stock, "Estoque inicial");
  const product = getProduct(id)!;
  logActivity("product", "Produto cadastrado", product.name, `/produtos/${id}`);
  emit("product.created", { product: publicProduct(product) });
  return product;
}

/**
 * Cria um produto que veio de um anúncio já existente no marketplace. Difere
 * do cadastro normal: não dispara o evento "produto cadastrado" (para não
 * acionar fluxos que criariam outro anúncio) nem reenvia o estoque ao marketplace.
 */
export function createImportedProduct(input: ProductInput, source: string): Product {
  const sku = input.sku?.trim() || nextSku();
  const stock = Math.max(0, input.stock ?? 0);
  const data: Record<string, unknown> = { ...input, sku, stock, attributes_json: JSON.stringify(input.attributes ?? []) };
  const cols = [...PRODUCT_COLS.filter((c) => data[c] !== undefined), "stock", "attributes_json"];
  const tx = db().transaction(() => {
    const info = db()
      .prepare(`INSERT INTO products (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`)
      .run(...cols.map((c) => data[c]));
    const id = Number(info.lastInsertRowid);
    if (stock) {
      db()
        .prepare("INSERT INTO stock_movements (product_id, delta, balance, reason, ref) VALUES (?, ?, ?, ?, ?)")
        .run(id, stock, stock, "Estoque importado do anúncio", source);
    }
    return id;
  });
  return getProduct(tx())!;
}

export function setProductDescription(id: number, description: string) {
  db().prepare("UPDATE products SET description = ?, updated_at = datetime('now') WHERE id = ? AND description = ''").run(description, id);
}

export function updateProduct(id: number, input: ProductInput): Product {
  const current = getProduct(id);
  if (!current) throw new Error("Produto não encontrado.");
  const data: Record<string, unknown> = { ...input };
  if (input.attributes) data.attributes_json = JSON.stringify(input.attributes);
  const cols = [...PRODUCT_COLS, "attributes_json" as const].filter((c) => data[c] !== undefined);
  if (cols.length) {
    db()
      .prepare(`UPDATE products SET ${cols.map((c) => `${c} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ?`)
      .run(...cols.map((c) => data[c]), id);
  }
  if (input.stock !== undefined && input.stock !== current.stock) {
    adjustStock(id, input.stock - current.stock, "Ajuste manual");
  }
  return getProduct(id)!;
}

export function publicProduct(p: Product) {
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    brand: p.brand,
    model: p.model,
    description: p.description,
    condition: p.condition,
    gtin: p.gtin,
    cost: p.cost_cents / 100,
    price: p.price_cents / 100,
    stock: p.stock,
    min_stock: p.min_stock,
    weight_g: p.weight_g,
    dimensions_cm: { length: p.length_cm, width: p.width_cm, height: p.height_cm },
    warranty: p.warranty,
    attributes: JSON.parse(p.attributes_json) as Attr[],
    status: p.status,
    images: listImages(p.id).length,
  };
}

export function listImages(productId: number): ProductImage[] {
  return db()
    .prepare("SELECT * FROM product_images WHERE product_id = ? ORDER BY position, id")
    .all(productId) as ProductImage[];
}

export function addImage(productId: number, file: string) {
  const pos = db()
    .prepare("SELECT COALESCE(MAX(position), -1) + 1 AS p FROM product_images WHERE product_id = ?")
    .get(productId) as { p: number };
  db().prepare("INSERT INTO product_images (product_id, file, position) VALUES (?, ?, ?)").run(productId, file, pos.p);
}

export function removeImage(id: number): ProductImage | undefined {
  const img = db().prepare("SELECT * FROM product_images WHERE id = ?").get(id) as ProductImage | undefined;
  if (img) db().prepare("DELETE FROM product_images WHERE id = ?").run(id);
  return img;
}

// ---------- Estoque ----------

/**
 * Única porta de entrada para mexer em estoque: grava o movimento, dispara os
 * eventos e agenda a sincronização da quantidade nos anúncios ativos.
 */
export function adjustStock(productId: number, delta: number, reason: string, ref = ""): Product {
  const tx = db().transaction(() => {
    const p = getProduct(productId);
    if (!p) throw new Error("Produto não encontrado.");
    const balance = Math.max(0, p.stock + delta);
    const applied = balance - p.stock;
    db().prepare("UPDATE products SET stock = ?, updated_at = datetime('now') WHERE id = ?").run(balance, productId);
    db()
      .prepare("INSERT INTO stock_movements (product_id, delta, balance, reason, ref) VALUES (?, ?, ?, ?, ?)")
      .run(productId, applied, balance, reason, ref);
    return { before: p, balance };
  });
  const { before, balance } = tx();
  const product = getProduct(productId)!;
  if (balance !== before.stock) {
    emit("stock.changed", { product: publicProduct(product), previous_stock: before.stock });
    if (balance <= product.min_stock && before.stock > product.min_stock) {
      logActivity("stock", "Estoque baixo", `${product.name}: ${balance} un.`, `/produtos/${productId}`);
      emit("stock.low", { product: publicProduct(product) });
    }
    setImmediate(() => {
      import("./services/listings")
        .then((m) => m.syncStockToMarketplaces(productId))
        .catch((err) => console.error("[estoque] falha ao sincronizar anúncios:", err));
    });
  }
  return product;
}

export function listStockMovements(limit = 100) {
  return db()
    .prepare(
      `SELECT m.*, p.name AS product_name, p.sku FROM stock_movements m
       JOIN products p ON p.id = m.product_id ORDER BY m.id DESC LIMIT ?`,
    )
    .all(limit) as Array<{
    id: number;
    product_id: number;
    delta: number;
    balance: number;
    reason: string;
    ref: string;
    created_at: string;
    product_name: string;
    sku: string;
  }>;
}

// ---------- Contas de marketplace ----------

export function listAccounts(marketplace?: string): Account[] {
  return (
    marketplace
      ? db().prepare("SELECT * FROM marketplace_accounts WHERE marketplace = ? ORDER BY id").all(marketplace)
      : db().prepare("SELECT * FROM marketplace_accounts ORDER BY id").all()
  ) as Account[];
}

export function getAccount(id: number): Account | undefined {
  return db().prepare("SELECT * FROM marketplace_accounts WHERE id = ?").get(id) as Account | undefined;
}

export function upsertAccount(a: {
  marketplace: string;
  nickname: string;
  external_user_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  meta?: Record<string, unknown>;
}): Account {
  db()
    .prepare(
      `INSERT INTO marketplace_accounts (marketplace, nickname, external_user_id, access_token, refresh_token, expires_at, meta_json, status)
       VALUES (@marketplace, @nickname, @external_user_id, @access_token, @refresh_token, @expires_at, @meta_json, 'connected')
       ON CONFLICT(marketplace, external_user_id) DO UPDATE SET
         nickname = excluded.nickname, access_token = excluded.access_token, refresh_token = excluded.refresh_token,
         expires_at = excluded.expires_at, meta_json = excluded.meta_json, status = 'connected'`,
    )
    .run({ ...a, meta_json: JSON.stringify(a.meta ?? {}) });
  return db()
    .prepare("SELECT * FROM marketplace_accounts WHERE marketplace = ? AND external_user_id = ?")
    .get(a.marketplace, a.external_user_id) as Account;
}

export function updateAccountTokens(id: number, access: string, refresh: string, expiresAt: number) {
  db()
    .prepare("UPDATE marketplace_accounts SET access_token = ?, refresh_token = ?, expires_at = ?, status = 'connected' WHERE id = ?")
    .run(access, refresh, expiresAt, id);
}

export function setAccountStatus(id: number, status: string) {
  db().prepare("UPDATE marketplace_accounts SET status = ? WHERE id = ?").run(status, id);
}

export function deleteAccount(id: number) {
  db().prepare("DELETE FROM marketplace_accounts WHERE id = ?").run(id);
}

// ---------- Anúncios ----------

export type ListingRow = Listing & { product_name: string; sku: string; stock: number };

export function listListings(opts: { status?: string; productId?: number } = {}): ListingRow[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.status) {
    where.push("l.status = ?");
    params.push(opts.status);
  }
  if (opts.productId) {
    where.push("l.product_id = ?");
    params.push(opts.productId);
  }
  return db()
    .prepare(
      `SELECT l.*, p.name AS product_name, p.sku, p.stock FROM listings l JOIN products p ON p.id = l.product_id
       ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY l.updated_at DESC, l.id DESC`,
    )
    .all(...params) as ListingRow[];
}

export function getListing(id: number): Listing | undefined {
  return db().prepare("SELECT * FROM listings WHERE id = ?").get(id) as Listing | undefined;
}

export function getListingFor(productId: number, marketplace: string): Listing | undefined {
  return db().prepare("SELECT * FROM listings WHERE product_id = ? AND marketplace = ?").get(productId, marketplace) as
    | Listing
    | undefined;
}

export function getListingByExternalId(marketplace: string, externalId: string): Listing | undefined {
  return db().prepare("SELECT * FROM listings WHERE marketplace = ? AND external_id = ?").get(marketplace, externalId) as
    | Listing
    | undefined;
}

export type ListingDraft = {
  title?: string;
  description?: string;
  category_id?: string;
  category_name?: string;
  listing_type?: string;
  price_cents?: number;
  attributes?: Attr[];
};

/** Registra no app um anúncio que já está publicado no marketplace. */
export function createImportedListing(
  productId: number,
  accountId: number,
  l: { marketplace: string; external_id: string; permalink: string; status: "active" | "paused"; title: string; category_id: string; listing_type: string; price_cents: number; attributes: Attr[] },
): Listing {
  const info = db()
    .prepare(
      `INSERT INTO listings (product_id, marketplace, account_id, status, title, category_id, listing_type, price_cents, attributes_json, external_id, permalink, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
    )
    .run(productId, l.marketplace, accountId, l.status, l.title, l.category_id, l.listing_type, l.price_cents, JSON.stringify(l.attributes), l.external_id, l.permalink);
  return getListing(Number(info.lastInsertRowid))!;
}

export function setListingDescription(id: number, description: string) {
  db().prepare("UPDATE listings SET description = ? WHERE id = ? AND description = ''").run(description, id);
}

/** Cria ou atualiza o rascunho do anúncio. Mudar o conteúdo invalida revisão e aprovação anteriores. */
export function saveListingDraft(productId: number, marketplace: string, draft: ListingDraft): Listing {
  const product = getProduct(productId);
  if (!product) throw new Error("Produto não encontrado.");
  let listing = getListingFor(productId, marketplace);
  if (!listing) {
    const info = db()
      .prepare("INSERT INTO listings (product_id, marketplace, title, description, price_cents) VALUES (?, ?, ?, ?, ?)")
      .run(productId, marketplace, product.name, product.description, product.price_cents);
    listing = getListing(Number(info.lastInsertRowid))!;
  }
  const data: Record<string, unknown> = { ...draft };
  if (draft.attributes) data.attributes_json = JSON.stringify(draft.attributes);
  const cols = ["title", "description", "category_id", "category_name", "listing_type", "price_cents", "attributes_json"].filter(
    (c) => data[c] !== undefined,
  );
  if (cols.length) {
    const published = ["active", "paused"].includes(listing.status);
    db()
      .prepare(
        `UPDATE listings SET ${cols.map((c) => `${c} = ?`).join(", ")},
           ${published ? "" : "status = CASE WHEN status = 'reviewing' THEN 'reviewing' ELSE 'draft' END, approved_at = NULL, review_json = '', review_score = NULL,"}
           last_error = '', updated_at = datetime('now') WHERE id = ?`,
      )
      .run(...cols.map((c) => data[c]), listing.id);
  }
  return getListing(listing.id)!;
}

export function setListingStatus(id: number, status: Listing["status"], extra: Partial<Listing> = {}) {
  const cols = Object.keys(extra);
  db()
    .prepare(
      `UPDATE listings SET status = ?, ${cols.map((c) => `${c} = ?`).join(", ")}${cols.length ? "," : ""} updated_at = datetime('now') WHERE id = ?`,
    )
    .run(status, ...cols.map((c) => (extra as Record<string, unknown>)[c]), id);
}

export function saveReview(listingId: number, review: Review) {
  db()
    .prepare("UPDATE listings SET review_json = ?, review_score = ?, status = 'reviewed', updated_at = datetime('now') WHERE id = ?")
    .run(JSON.stringify(review), review.score, listingId);
}

export function publicListing(l: Listing) {
  return {
    id: l.id,
    product_id: l.product_id,
    marketplace: l.marketplace,
    status: l.status,
    title: l.title,
    description: l.description,
    category_id: l.category_id,
    category_name: l.category_name,
    listing_type: l.listing_type,
    price: l.price_cents / 100,
    attributes: JSON.parse(l.attributes_json) as Attr[],
    external_id: l.external_id,
    permalink: l.permalink,
    review: l.review_json ? (JSON.parse(l.review_json) as Review) : null,
    approved_by_human: Boolean(l.approved_at),
    last_error: l.last_error,
  };
}

// ---------- Pedidos ----------

export type OrderInput = {
  marketplace: string;
  account_id: number | null;
  external_id: string;
  status: string;
  buyer: string;
  total_cents: number;
  fee_cents: number;
  shipping_cents: number;
  ordered_at: string;
  raw?: unknown;
  items: Array<{ external_item_id: string; sku: string; title: string; quantity: number; unit_price_cents: number }>;
};

const PAID = new Set(["paid", "shipped", "delivered"]);

/**
 * Grava (ou atualiza) um pedido vindo do marketplace. É idempotente: o estoque
 * só é baixado uma vez por pedido pago e devolvido uma vez se for cancelado.
 */
export function upsertOrder(input: OrderInput): { order: Order; created: boolean } {
  const existing = db()
    .prepare("SELECT * FROM orders WHERE marketplace = ? AND external_id = ?")
    .get(input.marketplace, input.external_id) as Order | undefined;

  const resolved = input.items.map((it) => {
    const listing = it.external_item_id ? getListingByExternalId(input.marketplace, it.external_item_id) : undefined;
    const product = listing ? getProduct(listing.product_id) : it.sku ? getProductBySku(it.sku) : undefined;
    return { ...it, listing_id: listing?.id ?? null, product_id: product?.id ?? null, cost: product?.cost_cents ?? 0 };
  });
  const cost = resolved.reduce((s, it) => s + it.cost * it.quantity, 0);

  let orderId: number;
  if (existing) {
    orderId = existing.id;
    db()
      .prepare("UPDATE orders SET status = ?, total_cents = ?, fee_cents = ?, shipping_cents = ?, raw_json = ? WHERE id = ?")
      .run(input.status, input.total_cents, input.fee_cents, input.shipping_cents, JSON.stringify(input.raw ?? {}), orderId);
  } else {
    const info = db()
      .prepare(
        `INSERT INTO orders (marketplace, account_id, external_id, status, buyer, total_cents, fee_cents, shipping_cents, cost_cents, ordered_at, raw_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime(?), ?)`,
      )
      .run(
        input.marketplace,
        input.account_id,
        input.external_id,
        input.status,
        input.buyer,
        input.total_cents,
        input.fee_cents,
        input.shipping_cents,
        cost,
        input.ordered_at,
        JSON.stringify(input.raw ?? {}),
      );
    orderId = Number(info.lastInsertRowid);
    const ins = db().prepare(
      `INSERT INTO order_items (order_id, product_id, listing_id, external_item_id, sku, title, quantity, unit_price_cents)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const it of resolved) {
      ins.run(orderId, it.product_id, it.listing_id, it.external_item_id, it.sku, it.title, it.quantity, it.unit_price_cents);
    }
  }

  const order = db().prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as Order;
  const items = listOrderItems(orderId);
  const ref = `${input.marketplace}:${input.external_id}`;
  if (PAID.has(order.status) && !order.stock_applied) {
    db().prepare("UPDATE orders SET stock_applied = 1 WHERE id = ?").run(orderId);
    for (const it of items) if (it.product_id) adjustStock(it.product_id, -it.quantity, "Venda", ref);
  } else if (order.status === "cancelled" && order.stock_applied) {
    db().prepare("UPDATE orders SET stock_applied = 0 WHERE id = ?").run(orderId);
    for (const it of items) if (it.product_id) adjustStock(it.product_id, it.quantity, "Pedido cancelado", ref);
  }

  if (!existing) {
    logActivity("order", "Novo pedido", `${input.buyer || "Comprador"} · ${(input.total_cents / 100).toFixed(2)}`, "/pedidos");
    emit("order.created", {
      order: {
        id: orderId,
        marketplace: input.marketplace,
        external_id: input.external_id,
        status: input.status,
        buyer: input.buyer,
        total: input.total_cents / 100,
        items: items.map((i) => ({ sku: i.sku, title: i.title, quantity: i.quantity, product_id: i.product_id })),
      },
    });
  }
  return { order: db().prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as Order, created: !existing };
}

export function listOrders(opts: { days?: number; status?: string; limit?: number } = {}): Order[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.days) {
    where.push("ordered_at >= datetime('now', ?)");
    params.push(`-${opts.days} days`);
  }
  if (opts.status) {
    where.push("status = ?");
    params.push(opts.status);
  }
  return db()
    .prepare(
      `SELECT * FROM orders ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY ordered_at DESC LIMIT ?`,
    )
    .all(...params, opts.limit ?? 200) as Order[];
}

export function listOrderItems(orderId: number): OrderItem[] {
  return db().prepare("SELECT * FROM order_items WHERE order_id = ?").all(orderId) as OrderItem[];
}

export type SalesSummary = {
  days: number;
  revenue: number;
  orders: number;
  units: number;
  avg_ticket: number;
  fees: number;
  estimated_profit: number;
  previous: { revenue: number; orders: number };
  by_day: Array<{ day: string; revenue: number; orders: number }>;
  top_products: Array<{ title: string; sku: string; units: number; revenue: number }>;
};

/** Resumo de vendas (pedidos pagos) dos últimos N dias, com o período anterior para comparação. */
export function salesSummary(days: number): SalesSummary {
  const paid = "status IN ('paid','shipped','delivered')";
  const cur = db()
    .prepare(
      `SELECT COALESCE(SUM(total_cents),0) AS revenue, COUNT(*) AS orders, COALESCE(SUM(fee_cents),0) AS fees,
              COALESCE(SUM(cost_cents),0) AS cost, COALESCE(SUM(shipping_cents),0) AS shipping
       FROM orders WHERE ${paid} AND ordered_at >= datetime('now', ?)`,
    )
    .get(`-${days} days`) as { revenue: number; orders: number; fees: number; cost: number; shipping: number };
  const prev = db()
    .prepare(
      `SELECT COALESCE(SUM(total_cents),0) AS revenue, COUNT(*) AS orders FROM orders
       WHERE ${paid} AND ordered_at >= datetime('now', ?) AND ordered_at < datetime('now', ?)`,
    )
    .get(`-${days * 2} days`, `-${days} days`) as { revenue: number; orders: number };
  const units = db()
    .prepare(
      `SELECT COALESCE(SUM(i.quantity),0) AS units FROM order_items i JOIN orders o ON o.id = i.order_id
       WHERE o.${paid} AND o.ordered_at >= datetime('now', ?)`,
    )
    .get(`-${days} days`) as { units: number };
  const rows = db()
    .prepare(
      `SELECT date(ordered_at, '-3 hours') AS day, SUM(total_cents) AS revenue, COUNT(*) AS orders
       FROM orders WHERE ${paid} AND ordered_at >= datetime('now', ?) GROUP BY day`,
    )
    .all(`-${days} days`) as Array<{ day: string; revenue: number; orders: number }>;
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const series: SalesSummary["by_day"] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - 3 * 3600_000 - i * 86400_000).toISOString().slice(0, 10);
    const r = byDay.get(d);
    series.push({ day: d, revenue: (r?.revenue ?? 0) / 100, orders: r?.orders ?? 0 });
  }
  const top = db()
    .prepare(
      `SELECT i.title, i.sku, SUM(i.quantity) AS units, SUM(i.quantity * i.unit_price_cents) AS revenue
       FROM order_items i JOIN orders o ON o.id = i.order_id
       WHERE o.${paid} AND o.ordered_at >= datetime('now', ?)
       GROUP BY COALESCE(i.product_id, i.title) ORDER BY revenue DESC LIMIT 5`,
    )
    .all(`-${days} days`) as Array<{ title: string; sku: string; units: number; revenue: number }>;
  return {
    days,
    revenue: cur.revenue / 100,
    orders: cur.orders,
    units: units.units,
    avg_ticket: cur.orders ? cur.revenue / cur.orders / 100 : 0,
    fees: cur.fees / 100,
    estimated_profit: (cur.revenue - cur.fees - cur.cost - cur.shipping) / 100,
    previous: { revenue: prev.revenue / 100, orders: prev.orders },
    by_day: series,
    top_products: top.map((t) => ({ ...t, revenue: t.revenue / 100 })),
  };
}

export function listActivity(limit = 20) {
  return db().prepare("SELECT * FROM activity ORDER BY id DESC LIMIT ?").all(limit) as Array<{
    id: number;
    type: string;
    title: string;
    message: string;
    link: string;
    created_at: string;
  }>;
}
