export type Attr = { id: string; name?: string; value: string };

export type Product = {
  id: number;
  sku: string;
  name: string;
  brand: string;
  model: string;
  description: string;
  condition: "new" | "used";
  gtin: string;
  cost_cents: number;
  price_cents: number;
  stock: number;
  min_stock: number;
  weight_g: number;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  warranty: string;
  attributes_json: string;
  status: "active" | "archived";
  created_at: string;
  updated_at: string;
};

export type ProductImage = { id: number; product_id: number; file: string; position: number };

export type ListingStatus =
  | "draft"
  | "reviewing"
  | "reviewed"
  | "approved"
  | "publishing"
  | "active"
  | "paused"
  | "closed"
  | "error";

export type Listing = {
  id: number;
  product_id: number;
  marketplace: string;
  account_id: number | null;
  status: ListingStatus;
  title: string;
  description: string;
  category_id: string;
  category_name: string;
  listing_type: string;
  price_cents: number;
  attributes_json: string;
  external_id: string;
  permalink: string;
  review_json: string;
  review_score: number | null;
  approved_at: string | null;
  last_error: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ReviewIssue = {
  severity: "blocker" | "warning" | "suggestion";
  field: string;
  message: string;
  suggestion?: string;
};

export type Review = {
  score: number;
  verdict: "approved" | "needs_changes";
  summary: string;
  issues: ReviewIssue[];
  reviewed_at: string;
};

export type Account = {
  id: number;
  marketplace: string;
  nickname: string;
  external_user_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  meta_json: string;
  status: string;
  created_at: string;
};

export type Order = {
  id: number;
  marketplace: string;
  account_id: number | null;
  external_id: string;
  status: string;
  buyer: string;
  total_cents: number;
  fee_cents: number;
  shipping_cents: number;
  cost_cents: number;
  stock_applied: number;
  ordered_at: string;
  created_at: string;
};

export type OrderItem = {
  id: number;
  order_id: number;
  product_id: number | null;
  listing_id: number | null;
  external_item_id: string;
  sku: string;
  title: string;
  quantity: number;
  unit_price_cents: number;
};

export const LISTING_STATUS_LABEL: Record<ListingStatus, string> = {
  draft: "Rascunho",
  reviewing: "IA revisando",
  reviewed: "Revisado",
  approved: "Aprovado",
  publishing: "Publicando",
  active: "Ativo",
  paused: "Pausado",
  closed: "Encerrado",
  error: "Erro",
};
