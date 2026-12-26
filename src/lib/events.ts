import { db } from "./db";

export type AppEvent =
  | "product.created"
  | "stock.low"
  | "stock.changed"
  | "order.created"
  | "listing.reviewed"
  | "listing.published"
  | "listing.error";

export const EVENT_LABELS: Record<AppEvent, string> = {
  "product.created": "Produto cadastrado",
  "stock.low": "Estoque baixo",
  "stock.changed": "Estoque alterado",
  "order.created": "Novo pedido",
  "listing.reviewed": "Anúncio revisado pela IA",
  "listing.published": "Anúncio publicado",
  "listing.error": "Erro em anúncio",
};

export function logActivity(type: string, title: string, message = "", link = "") {
  db().prepare("INSERT INTO activity (type, title, message, link) VALUES (?, ?, ?, ?)").run(type, title, message, link);
}

/**
 * Dispara um evento de negócio. Os fluxos com gatilho nesse evento rodam em
 * segundo plano; falha de fluxo nunca derruba a operação que emitiu o evento.
 */
export function emit(event: AppEvent, payload: Record<string, unknown>) {
  setImmediate(() => {
    import("./workflows/engine")
      .then((m) => m.dispatchEvent(event, payload))
      .catch((err) => console.error(`[eventos] falha ao despachar ${event}:`, err));
  });
}
