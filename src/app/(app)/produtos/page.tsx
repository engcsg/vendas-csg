import Link from "next/link";
import { Empty, PageHeader, Tabs, Badge } from "@/components/ui";
import { brl } from "@/lib/format";
import { listImages, listListings, listProducts } from "@/lib/store";
import { marketplaceName } from "@/lib/marketplaces";

export default async function ProdutosPage({ searchParams }: PageProps<"/produtos">) {
  const sp = await searchParams;
  const tab = sp.ver === "arquivados" ? "archived" : "active";
  const query = typeof sp.q === "string" ? sp.q : "";
  const products = listProducts({ status: tab, query });
  const listings = listListings();
  return (
    <>
      <PageHeader title="Produtos" description="O cadastro é a fonte de verdade: estoque e anúncios partem daqui.">
        <Link href="/produtos/novo" className="btn btn-primary">
          Cadastrar produto
        </Link>
      </PageHeader>
      <div className="flex items-start justify-between gap-4">
        <Tabs
          current={tab}
          items={[
            { key: "active", href: "/produtos", label: "Ativos" },
            { key: "archived", href: "/produtos?ver=arquivados", label: "Arquivados" },
          ]}
        />
        <form className="w-64">
          {tab === "archived" && <input type="hidden" name="ver" value="arquivados" />}
          <input name="q" defaultValue={query} placeholder="Buscar por nome, SKU ou marca" className="input" />
        </form>
      </div>
      {products.length === 0 ? (
        <Empty title={query ? "Nenhum produto encontrado" : "Nenhum produto cadastrado"}>
          {!query && "Cadastre o primeiro produto para a IA montar e revisar o anúncio."}
        </Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead>
              <tr>
                <th className="th">Produto</th>
                <th className="th">SKU</th>
                <th className="th text-right">Preço</th>
                <th className="th text-right">Estoque</th>
                <th className="th">Anúncios</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => {
                const img = listImages(p.id)[0];
                const mine = listings.filter((l) => l.product_id === p.id);
                const low = p.stock <= p.min_stock;
                return (
                  <tr key={p.id} className="hover:bg-paper/60">
                    <td className="td">
                      <Link href={`/produtos/${p.id}`} className="flex items-center gap-3">
                        {img ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/uploads/${img.file}`} alt="" className="size-10 rounded-md border border-line object-cover" />
                        ) : (
                          <span className="size-10 rounded-md border border-dashed border-line bg-wash" />
                        )}
                        <span>
                          <span className="block font-medium">{p.name}</span>
                          <span className="text-xs text-muted">{[p.brand, p.model].filter(Boolean).join(" · ") || "Sem marca"}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="td font-mono text-xs text-muted">{p.sku}</td>
                    <td className="td num text-right">{brl(p.price_cents)}</td>
                    <td className={`td num text-right ${low ? "font-medium text-bad" : ""}`}>{p.stock}</td>
                    <td className="td">
                      <div className="flex flex-wrap gap-1">
                        {mine.length === 0 && <span className="text-xs text-faint">Sem anúncio</span>}
                        {mine.map((l) => (
                          <Badge key={l.id} tone={l.status === "active" ? "good" : l.status === "error" ? "bad" : "neutral"}>
                            {marketplaceName(l.marketplace)}
                          </Badge>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
