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
