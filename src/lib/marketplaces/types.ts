import type { OrderInput } from "../store";
import type { Account, Attr } from "../types";

export type CategorySuggestion = { category_id: string; category_name: string; domain_name?: string };

export type CategoryAttribute = {
  id: string;
  name: string;
  required: boolean;
  value_type: string;
  /** Valores aceitos (quando a lista é fechada). Limitado aos primeiros 40. */
  values?: string[];
  hint?: string;
};

export type CategoryInfo = {
  id: string;
  name: string;
  max_title_length: number;
  attributes: CategoryAttribute[];
};

export type PublishPayload = {
  sku: string;
  title: string;
  description: string;
  category_id: string;
  listing_type: string;
  price_cents: number;
  stock: number;
  condition: "new" | "used";
  gtin: string;
  warranty: string;
  attributes: Attr[];
  /** Caminhos absolutos das imagens no disco. */
  image_files: string[];
};

export type PublishResult = { external_id: string; permalink: string; status: "active" | "paused" };

/** Anúncio que já existe na conta do marketplace, lido para importação. */
export type RemoteListing = {
  external_id: string;
  title: string;
  permalink: string;
  status: "active" | "paused" | "closed";
  category_id: string;
  listing_type: string;
  price_cents: number;
  stock: number;
  sku: string;
  condition: "new" | "used";
  gtin: string;
  warranty: string;
  attributes: Attr[];
  picture_urls: string[];
  /** Anúncios com variações têm estoque por variação, que o app ainda não controla. */
  has_variations: boolean;
};

export type ListingUpdate = { stock?: number; price_cents?: number; status?: "active" | "paused" | "closed" };

/**
 * Contrato que cada marketplace implementa. Para adicionar um novo canal
 * (Shopee, Amazon, Magalu...), crie um adaptador e registre em ./index.ts.
 */
export interface MarketplaceAdapter {
  id: string;
  name: string;
  listingTypes: Array<{ id: string; name: string }>;
  predictCategory(account: Account, title: string): Promise<CategorySuggestion[]>;
  getCategoryInfo(account: Account, categoryId: string): Promise<CategoryInfo>;
  validate(account: Account, payload: PublishPayload): Promise<{ ok: boolean; errors: string[] }>;
  publish(account: Account, payload: PublishPayload): Promise<PublishResult>;
  update(account: Account, externalId: string, update: ListingUpdate): Promise<void>;
  fetchOrders(account: Account, since: Date): Promise<OrderInput[]>;
  fetchOrder?(account: Account, externalOrderId: string): Promise<OrderInput | null>;
  /** Lista os anúncios ativos e pausados que já existem na conta (para importação). */
  listRemoteListings?(account: Account): Promise<RemoteListing[]>;
  fetchRemoteDescription?(account: Account, externalId: string): Promise<string>;
}

export class MarketplaceError extends Error {
  constructor(
    message: string,
    public status?: number,
    public details?: unknown,
  ) {
    super(message);
  }
}
