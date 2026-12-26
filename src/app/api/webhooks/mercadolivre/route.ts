import { after } from "next/server";
import { mercadolivre } from "@/lib/marketplaces/mercadolivre";
import { listAccounts, upsertOrder } from "@/lib/store";

/**
 * Notificações do Mercado Livre. O corpo não é assinado, então serve só de
 * aviso: o pedido é sempre buscado na API com o token da conta conectada.
 * O ML exige resposta 200 rápida, por isso o trabalho roda depois da resposta.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { topic?: string; resource?: string; user_id?: number | string } | null;
  const match = body?.resource?.match(/^\/orders\/(\d+)$/);
  if (body && match && (body.topic === "orders_v2" || body.topic === "orders")) {
    const account = listAccounts("mercadolivre").find((a) => a.external_user_id === String(body.user_id) && a.status === "connected");
    if (account) {
      after(async () => {
        try {
          const order = await mercadolivre.fetchOrder!(account, match[1]);
          if (order) upsertOrder(order);
        } catch (err) {
          console.error("[webhook mercadolivre]", err);
        }
      });
    }
  }
  return Response.json({ ok: true });
}
