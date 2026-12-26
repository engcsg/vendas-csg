import Link from "next/link";
import { notFound } from "next/navigation";
import { archiveProductAction, createListingAction, removeImageAction, startReviewAction } from "@/app/actions";
import { ActionButton } from "@/components/client";
import { ProductForm } from "@/components/product-form";
import { ListingBadge, PageHeader } from "@/components/ui";
import { config } from "@/lib/config";
import { MARKETPLACES } from "@/lib/marketplaces";
import { getProduct, listAccounts, listImages, listListings } from "@/lib/store";

export default async function ProdutoPage({ params }: PageProps<"/produtos/[id]">) {
  const { id } = await params;
  const product = getProduct(Number(id));
  if (!product) notFound();
  const images = listImages(product.id);
  const listings = listListings({ productId: product.id });
  const accounts = listAccounts().filter((a) => a.status === "connected");
  const archived = product.status === "archived";
  return (
    <>
      <PageHeader title={product.name} description={`SKU ${product.sku}`} back={{ href: "/produtos", label: "Produtos" }}>
        <ActionButton action={archiveProductAction.bind(null, product.id, !archived)} className="btn">
          {archived ? "Reativar produto" : "Arquivar"}
        </ActionButton>
      </PageHeader>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] items-start gap-6">
        <ProductForm product={product} />
        <aside className="flex flex-col gap-5">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Anúncios</h2>
            <div className="flex flex-col gap-4">
              {Object.values(MARKETPLACES).map((m) => {
                const listing = listings.find((l) => l.marketplace === m.id);
                const isConnected = accounts.some((a) => a.marketplace === m.id);
                return (
                  <div key={m.id} className="border-b border-line pb-4 last:border-0 last:pb-0">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-medium">{m.name}</span>
                      {listing && <ListingBadge status={listing.status} />}
                    </div>
                    {!isConnected ? (
                      <p className="text-xs text-muted">
                        Conta não conectada.{" "}
                        <Link href="/configuracoes" className="underline">
                          Conectar
                        </Link>
                      </p>
                    ) : listing && !["draft", "error"].includes(listing.status) ? (
                      <Link href={`/anuncios/${listing.id}`} className="btn btn-sm">
                        Abrir anúncio
                      </Link>
                    ) : (
                      <div className="flex flex-col items-start gap-2">
                        <ActionButton action={startReviewAction.bind(null, product.id, m.id, false)} className="btn btn-ai btn-sm" pendingLabel="Iniciando…">
                          Montar e revisar com IA
                        </ActionButton>
                        {listing ? (
                          <Link href={`/anuncios/${listing.id}`} className="btn btn-sm">
                            Editar rascunho
                          </Link>
                        ) : (
                          <ActionButton action={createListingAction.bind(null, product.id, m.id)} className="btn btn-sm">
                            Criar rascunho manual
                          </ActionButton>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {!config.hasAiKey && <p className="mt-4 rounded-lg bg-warn-soft p-2.5 text-xs text-warn">A IA está sem chave de API. Veja Configurações.</p>}
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Imagens</h2>
            {images.length === 0 ? (
              <p className="text-xs text-muted">Nenhuma imagem. Sem imagem o marketplace recusa o anúncio.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {images.map((img, i) => (
                  <div key={img.id} className="group relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/uploads/${img.file}`} alt={`Imagem ${i + 1}`} className="aspect-square w-full rounded-md border border-line object-cover" />
                    <div className="mt-1">
                      <ActionButton action={removeImageAction.bind(null, img.id)} className="cursor-pointer text-xs text-muted hover:text-bad" confirm="Remover esta imagem?">
                        Remover
                      </ActionButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
