import { syncOrdersAction } from "@/app/actions";
import { ActionButton } from "@/components/client";
import { Empty, OrderBadge, PageHeader } from "@/components/ui";
import { brl, dateTime } from "@/lib/format";
import { marketplaceName } from "@/lib/marketplaces";
import { listOrderItems, listOrders } from "@/lib/store";

export default function PedidosPage() {
  const orders = listOrders({ limit: 200 });
  return (
    <>
      <PageHeader title="Pedidos" description="Vendas importadas dos marketplaces. Pedido pago baixa o estoque sozinho.">
        <ActionButton action={syncOrdersAction} className="btn" pendingLabel="Sincronizando…">
          Sincronizar agora
        </ActionButton>
      </PageHeader>
      {orders.length === 0 ? (
        <Empty title="Nenhum pedido ainda">Os pedidos aparecem aqui quando o marketplace avisa a venda ou na sincronização a cada 15 minutos.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead>
              <tr>
                <th className="th">Pedido</th>
                <th className="th">Data</th>
                <th className="th">Itens</th>
                <th className="th">Comprador</th>
                <th className="th">Situação</th>
                <th className="th text-right">Tarifa</th>
                <th className="th text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="td">
                    <span className="block font-mono text-xs">{o.external_id}</span>
                    <span className="text-xs text-muted">{marketplaceName(o.marketplace)}</span>
                  </td>
                  <td className="td num text-muted">{dateTime(o.ordered_at)}</td>
                  <td className="td">
                    {listOrderItems(o.id).map((it) => (
                      <span key={it.id} className="block">
                        {it.quantity}× {it.title}
                        {!it.product_id && <span className="ml-1 text-xs text-warn">(sem produto vinculado)</span>}
                      </span>
                    ))}
                  </td>
                  <td className="td text-muted">{o.buyer || "—"}</td>
                  <td className="td">
                    <OrderBadge status={o.status} />
                  </td>
                  <td className="td num text-right text-muted">{brl(o.fee_cents)}</td>
                  <td className="td num text-right font-medium">{brl(o.total_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
