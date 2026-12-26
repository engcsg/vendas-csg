import { AlertTriangle, CircleAlert, Lightbulb, Sparkles } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { approveListingAction, listingStateAction, publishListingAction, saveListingAction, simulateSaleAction, startReviewAction } from "@/app/actions";
import { ActionButton, AutoRefresh } from "@/components/client";
import { ActionForm, AttrEditor, CountedInput, Field } from "@/components/forms";
import { ListingBadge, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { brl, dateTime } from "@/lib/format";
import { getAdapter } from "@/lib/marketplaces";
import { autonomy } from "@/lib/services/listings";
import { getListing, getProduct, listImages } from "@/lib/store";
import type { Attr, Review, ReviewIssue } from "@/lib/types";

const SEVERITY: Record<ReviewIssue["severity"], { label: string; cls: string; icon: typeof CircleAlert }> = {
  blocker: { label: "Bloqueio", cls: "text-bad", icon: CircleAlert },
  warning: { label: "Alerta", cls: "text-warn", icon: AlertTriangle },
  suggestion: { label: "Sugestão", cls: "text-muted", icon: Lightbulb },
};

export default async function AnuncioPage({ params }: PageProps<"/anuncios/[id]">) {
  const { id } = await params;
  const listing = getListing(Number(id));
  if (!listing) notFound();
  const product = getProduct(listing.product_id)!;
  const adapter = getAdapter(listing.marketplace);
  const review = listing.review_json ? (JSON.parse(listing.review_json) as Review) : null;
  const attrs = JSON.parse(listing.attributes_json) as Attr[];
  const images = listImages(product.id);
  const busy = listing.status === "reviewing" || listing.status === "publishing";
  const published = ["active", "paused", "closed"].includes(listing.status);
  const editable = !busy && listing.status !== "closed";
  const blockers = review?.issues.filter((i) => i.severity === "blocker").length ?? 0;
  const session = db()
    .prepare("SELECT id FROM agent_sessions WHERE kind = 'task' AND title LIKE ? ORDER BY id DESC LIMIT 1")
    .get(`%: ${product.name.slice(0, 100)}`) as { id: number } | undefined;

  return (
    <>
      <AutoRefresh active={busy} />
      <PageHeader title={listing.title || product.name} description={`${adapter.name} · produto ${product.sku}`} back={{ href: "/anuncios", label: "Anúncios" }}>
        <ListingBadge status={listing.status} />
        {listing.permalink && (
          <a href={listing.permalink} target="_blank" rel="noreferrer" className="btn">
            Ver no {adapter.name}
          </a>
        )}
      </PageHeader>

      {listing.last_error && (
        <div className="mb-5 rounded-xl border border-bad/30 bg-bad-soft px-4 py-3 text-[13px] text-bad">
          <strong className="font-semibold">Atenção: </strong>
          {listing.last_error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] items-start gap-6">
        <section className="card p-5">
          <h2 className="mb-4 font-semibold">Conteúdo do anúncio</h2>
          <fieldset disabled={!editable} className="disabled:opacity-60">
            <ActionForm action={saveListingAction} submit={published ? "Salvar" : "Salvar rascunho"}>
              <input type="hidden" name="id" value={listing.id} />
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
                <Field label="Título" className="sm:col-span-6">
                  <CountedInput name="title" defaultValue={listing.title} max={60} />
                </Field>
                <Field label="Código da categoria" className="sm:col-span-2" hint="A IA descobre na revisão.">
                  <input name="category_id" defaultValue={listing.category_id} className="input font-mono" />
                </Field>
                <Field label="Nome da categoria" className="sm:col-span-4">
                  <input name="category_name" defaultValue={listing.category_name} className="input" />
                </Field>
                <Field label="Tipo de anúncio" className="sm:col-span-3">
                  <select name="listing_type" defaultValue={listing.listing_type || adapter.listingTypes[0]?.id} className="input">
                    {adapter.listingTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Preço (R$)" className="sm:col-span-3" hint={`Cadastro: ${brl(product.price_cents)} · custo ${brl(product.cost_cents)}`}>
                  <input name="price" defaultValue={(listing.price_cents / 100).toFixed(2).replace(".", ",")} className="input num" inputMode="decimal" />
                </Field>
                <Field label="Descrição" className="sm:col-span-6">
                  <textarea name="description" rows={10} defaultValue={listing.description} className="input" />
                </Field>
                <div className="sm:col-span-6">
                  <span className="label">Atributos da categoria</span>
                  <AttrEditor initial={attrs} />
                  <span className="mt-2 block text-xs text-faint">Marca, modelo e as características do cadastro entram sozinhos.</span>
                </div>
              </div>
            </ActionForm>
          </fieldset>
          {!published && <p className="mt-4 text-xs text-faint">Salvar mudanças no rascunho descarta a revisão e a aprovação anteriores.</p>}
        </section>

        <aside className="flex flex-col gap-5">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Próximo passo</h2>
            {listing.status === "reviewing" && <p className="text-ai">O agente está montando e revisando o anúncio. Costuma levar de um a três minutos.</p>}
            {listing.status === "publishing" && <p className="text-warn">Publicando no {adapter.name}…</p>}
            {(listing.status === "draft" || listing.status === "error") && (
              <div className="flex flex-col items-start gap-2">
                <ActionButton action={startReviewAction.bind(null, product.id, listing.marketplace, false)} className="btn btn-ai" pendingLabel="Iniciando…">
                  <Sparkles size={15} /> Revisar com IA
                </ActionButton>
                <ActionButton
                  action={publishListingAction.bind(null, listing.id)}
                  className="btn"
                  confirm="Publicar sem a revisão da IA?"
                  pendingLabel="Publicando…"
                >
                  Publicar sem revisão
                </ActionButton>
              </div>
            )}
            {listing.status === "reviewed" && (
              <div className="flex flex-col items-start gap-2">
                {blockers > 0 ? (
                  <p className="mb-1 text-muted">A revisão achou {blockers} bloqueio(s). Corrija, salve e peça nova revisão.</p>
                ) : (
                  <ActionButton action={approveListingAction.bind(null, listing.id, true)} className="btn btn-primary" pendingLabel="Publicando…">
                    Aprovar e publicar
                  </ActionButton>
                )}
                <ActionButton action={startReviewAction.bind(null, product.id, listing.marketplace, false)} className="btn" pendingLabel="Iniciando…">
                  <Sparkles size={15} /> Revisar de novo
                </ActionButton>
                {blockers > 0 && (
                  <ActionButton
                    action={approveListingAction.bind(null, listing.id, true)}
                    className="btn btn-danger"
                    confirm="A revisão apontou bloqueios. Publicar mesmo assim?"
                    pendingLabel="Publicando…"
                  >
                    Publicar mesmo assim
                  </ActionButton>
                )}
              </div>
            )}
            {listing.status === "approved" && (
              <ActionButton action={publishListingAction.bind(null, listing.id)} className="btn btn-primary" pendingLabel="Publicando…">
                Publicar agora
              </ActionButton>
            )}
            {listing.status === "active" && (
              <div className="flex flex-col items-start gap-2">
                <p className="mb-1 text-muted">
                  No ar desde {listing.published_at ? dateTime(listing.published_at) : "agora"}. Código <span className="font-mono text-xs">{listing.external_id}</span>.
                </p>
                {listing.marketplace === "simulador" && (
                  <ActionButton action={simulateSaleAction.bind(null, listing.id)} className="btn btn-primary">
                    Simular uma venda
                  </ActionButton>
                )}
                <ActionButton action={listingStateAction.bind(null, listing.id, "paused")} className="btn">
                  Pausar anúncio
                </ActionButton>
              </div>
            )}
            {listing.status === "paused" && (
              <div className="flex flex-col items-start gap-2">
                <ActionButton action={listingStateAction.bind(null, listing.id, "active")} className="btn btn-primary">
                  Reativar anúncio
                </ActionButton>
                <ActionButton action={listingStateAction.bind(null, listing.id, "closed")} className="btn btn-danger" confirm="Encerrar o anúncio não tem volta. Continuar?">
                  Encerrar anúncio
                </ActionButton>
              </div>
            )}
            {listing.status === "closed" && <p className="text-muted">Anúncio encerrado.</p>}
            <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
              {autonomy() === "auto" ? "Modo automático: o agente publica sozinho quando a revisão aprova." : "Modo de aprovação: o agente só publica depois do seu aval."}{" "}
              <Link href="/configuracoes" className="underline">
                Alterar
              </Link>
            </p>
          </section>

          <section className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Revisão da IA</h2>
              {session && (
                <Link href={`/agente?s=${session.id}`} className="text-xs text-ai hover:underline">
                  Ver o trabalho do agente
                </Link>
              )}
            </div>
            {!review ? (
              <p className="text-muted">{listing.status === "reviewing" ? "Em andamento…" : "Ainda sem revisão."}</p>
            ) : (
              <>
                <div className="mb-3 flex items-baseline gap-3">
                  <span className="num text-4xl font-semibold tracking-tight">{review.score}</span>
                  <span className={`text-[13px] font-medium ${review.verdict === "approved" ? "text-accent" : "text-bad"}`}>
                    {review.verdict === "approved" ? "Aprovado para publicar" : "Precisa de ajustes"}
                  </span>
                </div>
                <p className="mb-4 text-muted">{review.summary}</p>
                <ul className="flex flex-col gap-3">
                  {review.issues.map((issue, i) => {
                    const s = SEVERITY[issue.severity];
                    return (
                      <li key={i} className="flex gap-2.5">
                        <s.icon size={15} className={`mt-0.5 shrink-0 ${s.cls}`} />
                        <div>
                          <p>
                            <span className={`font-medium ${s.cls}`}>{s.label}</span> <span className="text-muted">em {issue.field}</span>
                          </p>
                          <p>{issue.message}</p>
                          {issue.suggestion && <p className="mt-0.5 text-muted">{issue.suggestion}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-4 text-xs text-faint">Revisado em {dateTime(review.reviewed_at)}</p>
              </>
            )}
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Produto</h2>
            <dl className="grid grid-cols-2 gap-y-2">
              <dt className="text-muted">Estoque</dt>
              <dd className="num text-right font-medium">{product.stock}</dd>
              <dt className="text-muted">Imagens</dt>
              <dd className={`num text-right font-medium ${images.length ? "" : "text-bad"}`}>{images.length}</dd>
            </dl>
            <Link href={`/produtos/${product.id}`} className="btn btn-sm mt-3">
              Abrir cadastro
            </Link>
          </section>
        </aside>
      </div>
    </>
  );
}
