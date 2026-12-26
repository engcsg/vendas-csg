import { listAccounts } from "../store";
import type { Account } from "../types";
import { mercadolivre } from "./mercadolivre";
import { simulador } from "./simulador";
import type { MarketplaceAdapter } from "./types";

/** Registro dos marketplaces suportados. Novos canais entram aqui. */
export const MARKETPLACES: Record<string, MarketplaceAdapter> = {
  mercadolivre,
  simulador,
};

export function marketplaceName(id: string) {
  return MARKETPLACES[id]?.name ?? id;
}

export function getAdapter(id: string): MarketplaceAdapter {
  const a = MARKETPLACES[id];
  if (!a) throw new Error(`Marketplace desconhecido: ${id}. Disponíveis: ${Object.keys(MARKETPLACES).join(", ")}.`);
  return a;
}

/** Adaptador + conta conectada. Lança erro legível se não houver conta. */
export function connected(marketplace: string): { adapter: MarketplaceAdapter; account: Account } {
  const adapter = getAdapter(marketplace);
  const account = listAccounts(marketplace).find((a) => a.status === "connected");
  if (!account) {
    throw new Error(`Nenhuma conta conectada no ${adapter.name}. Conecte em Configurações > Marketplaces.`);
  }
  return { adapter, account };
}
