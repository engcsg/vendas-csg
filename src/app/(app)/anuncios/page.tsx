import Link from "next/link";
import { AutoRefresh } from "@/components/client";
import { Empty, ListingBadge, PageHeader, Tabs } from "@/components/ui";
import { brl } from "@/lib/format";
import { marketplaceName } from "@/lib/marketplaces";
import { listListings } from "@/lib/store";

const GROUPS: Record<string, { label: string; statuses: string[] }> = {
  todos: { label: "Todos", statuses: [] },
  preparo: { label: "Em preparo", statuses: ["draft", "reviewing", "reviewed", "approved", "publishing", "error"] },
  ativos: { label: "Ativos", statuses: ["active"] },
  pausados: { label: "Pausados e encerrados", statuses: ["paused", "closed"] },
};

export default async function AnunciosPage({ searchParams }: PageProps<"/anuncios">) {
  const sp = await searchParams;
  const tab = typeof sp.ver === "string" && GROUPS[sp.ver] ? sp.ver : "todos";
  const all = listListings();
  const rows = tab === "todos" ? all : all.filter((l) => GROUPS[tab].statuses.includes(l.status));
  return (
    <>
      <AutoRefresh active={all.some((l) => l.status === "reviewing" || l.status === "publishing")} />
      <PageHeader title="Anúncios" description="Cada anúncio nasce de um produto, passa pela revisão da IA e segue para o marketplace." />
      <Tabs
        current={tab}
        items={Object.entries(GROUPS).map(([key, g]) => ({
          key,
          label: g.label,
          href: key === "todos" ? "/anuncios" : `/anuncios?ver=${key}`,
          count: key === "todos" ? all.length : all.filter((l) => g.statuses.includes(l.status)).length,
        }))}
      />
      {rows.length === 0 ? (
        <Empty title="Nenhum anúncio aqui">
          Abra um produto e use “Montar e revisar com IA” para criar o primeiro. Para trazer os anúncios que já existem na sua conta, use “Importar anúncios” em{" "}
          <Link href="/configuracoes" className="underline">
            Configurações
          </Link>
          .{" "}
          <Link href="/produtos" className="underline">
            Ver produtos
          </Link>
        </Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead>
              <tr>
                <th className="th">Anúncio</th>
                <th className="th">Canal</th>
                <th className="th">Situação</th>
                <th className="th text-right">Nota da IA</th>
                <th className="th text-right">Estoque</th>
                <th className="th text-right">Preço</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id} className="hover:bg-paper/60">
                  <td className="td">
                    <Link href={`/anuncios/${l.id}`} className="block">
                      <span className="block font-medium">{l.title || l.product_name}</span>
                      <span className="text-xs text-muted">
                        {l.product_name} · {l.sku}
                      </span>
                    </Link>
                  </td>
                  <td className="td">{marketplaceName(l.marketplace)}</td>
                  <td className="td">
                    <ListingBadge status={l.status} />
                  </td>
                  <td className="td num text-right">{l.review_score ?? "—"}</td>
                  <td className="td num text-right">{l.stock}</td>
                  <td className="td num text-right">{brl(l.price_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
