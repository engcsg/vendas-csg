import { logActivity } from "../events";
import { getAdapter } from "../marketplaces";
import { getListing, getProduct, saveListingDraft, setListingStatus } from "../store";
import { createSession, sendToSession } from "./agent";
import type { Llm } from "./llm";

/**
 * Entrega ao agente o fluxo completo de anúncio de um produto: montar,
 * revisar e, se pedido e permitido, publicar. Roda em segundo plano; a tela
 * acompanha pelo status do anúncio e pela sessão do agente.
 */
export function startListingFlow(productId: number, marketplace: string, opts: { publish: boolean; llm?: Llm } = { publish: false }) {
  const product = getProduct(productId);
  if (!product) throw new Error("Produto não encontrado.");
  const adapter = getAdapter(marketplace);
  const listing = saveListingDraft(productId, marketplace, {});
  if (listing.status === "reviewing") throw new Error("A IA já está revisando este anúncio.");
  if (["active", "paused", "publishing"].includes(listing.status)) throw new Error("Este anúncio já está publicado.");
  setListingStatus(listing.id, "reviewing", { last_error: "" });

  const session = createSession("task", `${opts.publish ? "Anunciar" : "Revisar anúncio"}: ${product.name}`);
  const prompt = `Tarefa: preparar e revisar por completo o anúncio do produto #${productId} ("${product.name}") no marketplace "${marketplace}" (${adapter.name}). O rascunho é o anúncio #${listing.id}.

Siga a skill "revisao-de-anuncio". Ao final, registre o parecer com submit_listing_review.
${
  opts.publish
    ? "Depois do parecer, se ele for de aprovação, chame publish_listing. Se a ferramenta disser que falta aprovação humana, pare e informe."
    : "Não publique: esta tarefa termina no parecer."
}
Encerre com um resumo de três linhas do que você fez e do que o vendedor precisa decidir.`;

  const done = sendToSession(session.id, prompt, { llm: opts.llm })
    .then(() => {
      const after = getListing(listing.id);
      if (after?.status === "reviewing") {
        setListingStatus(listing.id, "error", { last_error: "A IA terminou sem registrar o parecer. Veja a conversa da tarefa e tente de novo." });
      }
    })
    .catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      const after = getListing(listing.id);
      if (after?.status === "reviewing") setListingStatus(listing.id, "error", { last_error: `Falha na revisão pela IA: ${message}` });
      logActivity("agent", "Falha na tarefa do agente", message, `/agente?s=${session.id}`);
    });

  return { started: true, listing_id: listing.id, session_id: session.id, done };
}
