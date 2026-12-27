import Link from "next/link";
import { RevenueChart } from "@/components/revenue-chart";
import { ListingBadge, OrderBadge, PageHeader, Tabs } from "@/components/ui";
import { brl, dateTime } from "@/lib/format";
import { marketplaceName } from "@/lib/marketplaces";
import { listActivity, listListings, listOrderItems, listOrders, listProducts, salesSummary } from "@/lib/store";
import type { ListingStatus } from "@/lib/types";

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function Delta({ now, before }: { now: number; before: number }) {
  if (!before) return <span className="text-xs text-faint">sem período anterior para comparar</span>;
  const pct = ((now - before) / before) * 100;
  const up = pct >= 0;
  return (
    <span className="text-xs text-muted">
      <span className={`font-medium ${up ? "text-accent" : "text-bad"}`}>
        {up ? "▲" : "▼"} {Math.abs(pct).toFixed(0)}%
      </span>{" "}
      contra o período anterior
    </span>
  );
}

function Kpi({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="card p-5">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="num mt-1 text-[26px] leading-tight font-semibold tracking-tight">{value}</p>
      <div className="mt-1 min-h-4">{children}</div>
    </div>
  );
}

export default async function PainelPage({ searchParams }: PageProps<"/painel">) {
  const sp = await searchParams;
  const days = [7, 30, 90].includes(Number(sp.dias)) ? Number(sp.dias) : 30;
  const s = salesSummary(days);
  const orders = listOrders({ limit: 6 });
  const products = listProducts({ status: "active" });
  const low = products.filter((p) => p.stock <= p.min_stock).slice(0, 6);
  const listings = listListings();
  const pending = listings.filter((l) => ["reviewed", "approved", "error"].includes(l.status)).slice(0, 5);
  const activity = listActivity(8);
  const active = listings.filter((l) => l.status === "active").length;

  return (
    <>
      <PageHeader title="Painel de vendas" description={`${products.length} produto(s) · ${active} anúncio(s) no ar`} />
      <Tabs
        current={String(days)}
        items={[7, 30, 90].map((d) => ({ key: String(d), label: `${d} dias`, href: d === 30 ? "/painel" : `/painel?dias=${d}` }))}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Kpi label="Faturamento" value={money(s.revenue)}>
          <Delta now={s.revenue} before={s.previous.revenue} />
        </Kpi>
        <Kpi label="Pedidos pagos" value={String(s.orders)}>
          <Delta now={s.orders} before={s.previous.orders} />
        </Kpi>
        <Kpi label="Ticket médio" value={money(s.avg_ticket)}>
          <span className="text-xs text-muted">{s.units} unidade(s) vendida(s)</span>
        </Kpi>
        <Kpi label="Lucro estimado" value={money(s.estimated_profit)}>
          <span className="text-xs text-muted">após {money(s.fees)} de tarifas e o custo dos produtos</span>
        </Kpi>
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4">
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Faturamento por dia</h2>
          {s.orders === 0 ? <p className="py-16 text-center text-muted">Sem vendas pagas neste período.</p> : <RevenueChart data={s.by_day} />}
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Mais vendidos</h2>
          {s.top_products.length === 0 && <p className="text-muted">Nada vendido no período.</p>}
          <ol className="flex flex-col gap-3">
            {s.top_products.map((t, i) => (
              <li key={i}>
                <div className="flex justify-between gap-3">
                  <span className="truncate">{t.title}</span>
                  <span className="num shrink-0 font-medium">{money(t.revenue)}</span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-wash">
                    <span className="block h-full rounded-full bg-accent" style={{ width: `${(t.revenue / s.top_products[0].revenue) * 100}%` }} />
                  </span>
                  <span className="num w-12 text-right text-xs text-muted">{t.units} un.</span>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4">
        <section className="card overflow-x-auto">
          <div className="flex items-center justify-between px-5 pt-4 pb-2">
            <h2 className="font-semibold">Últimos pedidos</h2>
            <Link href="/pedidos" className="text-xs text-muted hover:text-ink">
              Ver todos
            </Link>
          </div>
          {orders.length === 0 ? (
            <p className="px-5 pb-5 text-muted">Nenhum pedido ainda.</p>
          ) : (
            <table className="w-full">
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="td pl-5">
                      <span className="block truncate">{listOrderItems(o.id).map((i) => `${i.quantity}× ${i.title}`).join(", ") || o.external_id}</span>
                      <span className="text-xs text-muted">
                        {marketplaceName(o.marketplace)} · {dateTime(o.ordered_at)}
                      </span>
                    </td>
                    <td className="td">
                      <OrderBadge status={o.status} />
                    </td>
                    <td className="td num pr-5 text-right font-medium">{brl(o.total_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <div className="flex flex-col gap-4">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Precisa de você</h2>
            {pending.length === 0 && low.length === 0 && <p className="text-muted">Nada pendente.</p>}
            <ul className="flex flex-col gap-2.5">
              {pending.map((l) => (
                <li key={`l${l.id}`} className="flex items-center justify-between gap-3">
                  <Link href={`/anuncios/${l.id}`} className="truncate hover:underline">
                    {l.title || l.product_name}
                  </Link>
                  <ListingBadge status={l.status as ListingStatus} />
                </li>
              ))}
              {low.map((p) => (
                <li key={`p${p.id}`} className="flex items-center justify-between gap-3">
                  <Link href={`/produtos/${p.id}`} className="truncate hover:underline">
                    {p.name}
                  </Link>
                  <span className="num shrink-0 text-xs font-medium text-bad">estoque {p.stock}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Atividade</h2>
            {activity.length === 0 && <p className="text-muted">Sem atividade ainda.</p>}
            <ul className="flex flex-col gap-2.5">
              {activity.map((a) => (
                <li key={a.id}>
                  <p className="leading-snug">
                    {a.link ? (
                      <Link href={a.link} className="font-medium hover:underline">
                        {a.title}
                      </Link>
                    ) : (
                      <span className="font-medium">{a.title}</span>
                    )}
                    {a.message && <span className="text-muted"> · {a.message}</span>}
                  </p>
                  <p className="text-[11px] text-faint">{dateTime(a.created_at)}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
