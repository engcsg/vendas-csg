import { disconnectAccountAction, enableSimulatorAction, importListingsAction, setAutonomyAction, syncOrdersAction } from "@/app/actions";
import { ActionButton } from "@/components/client";
import { Badge, PageHeader } from "@/components/ui";
import { config } from "@/lib/config";
import { MARKETPLACES } from "@/lib/marketplaces";
import { meliRedirectUri } from "@/lib/marketplaces/mercadolivre";
import { autonomy } from "@/lib/services/listings";
import { listAccounts } from "@/lib/store";

export default async function ConfigPage({ searchParams }: PageProps<"/configuracoes">) {
  const sp = await searchParams;
  const accounts = listAccounts();
  const mode = autonomy();
  const meliReady = Boolean(config.meliAppId && config.meliClientSecret);
  const hasSim = accounts.some((a) => a.marketplace === "simulador");
  return (
    <div className="max-w-3xl">
      <PageHeader title="Configurações" />
      {typeof sp.erro === "string" && <div className="mb-5 rounded-xl border border-bad/30 bg-bad-soft px-4 py-3 text-[13px] text-bad">{sp.erro}</div>}
      {typeof sp.ok === "string" && <div className="mb-5 rounded-xl border border-accent/30 bg-accent-soft px-4 py-3 text-[13px] text-accent">{sp.ok}</div>}

      <section className="card mb-6 p-5">
        <h2 className="font-semibold">Marketplaces</h2>
        <p className="mt-0.5 mb-4 text-muted">Cada canal usa a API oficial do próprio marketplace, sem integrador no meio.</p>

        <div className="flex flex-col divide-y divide-line">
          <div className="py-4 first:pt-0">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="font-medium">Mercado Livre</p>
                <p className="text-xs text-muted">{meliReady ? "Aplicativo configurado no servidor." : "Falta configurar o aplicativo no servidor."}</p>
              </div>
              {meliReady && (
                <a href="/api/oauth/mercadolivre/start" className="btn btn-primary">
                  {accounts.some((a) => a.marketplace === "mercadolivre") ? "Reconectar conta" : "Conectar conta"}
                </a>
              )}
            </div>
            <div className="mt-3 rounded-lg bg-paper p-3 text-xs text-muted">
              <p className="mb-1.5 font-medium text-ink">Como configurar</p>
              <ol className="list-decimal space-y-1 pl-4">
                <li>Crie um aplicativo no DevCenter do Mercado Livre (developers.mercadolivre.com.br), com permissão de leitura e escrita.</li>
                <li>
                  URI de redirect: <code className="font-mono break-all text-ink">{meliRedirectUri()}</code>
                </li>
                <li>
                  URL de notificações (tópico orders_v2): <code className="font-mono break-all text-ink">{config.appUrl}/api/webhooks/mercadolivre</code>
                </li>
                <li>
                  Coloque o ID e a chave secreta no <code className="font-mono">.env</code> como MELI_APP_ID e MELI_CLIENT_SECRET e reinicie o app.
                </li>
              </ol>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <p className="font-medium">Simulador</p>
              <p className="text-xs text-muted">Canal de teste que roda no próprio servidor. Serve para experimentar o fluxo inteiro, com vendas simuladas, sem tocar em conta real.</p>
            </div>
            {!hasSim && (
              <ActionButton action={enableSimulatorAction} className="btn">
                Ativar simulador
              </ActionButton>
            )}
          </div>
        </div>

        {accounts.length > 0 && (
          <>
            <h3 className="mt-2 mb-2 text-xs font-medium text-muted">Contas conectadas</h3>
            <ul className="flex flex-col gap-2">
              {accounts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{MARKETPLACES[a.marketplace]?.name ?? a.marketplace}</span>
                    <span className="text-muted">{a.nickname}</span>
                    <Badge tone={a.status === "connected" ? "good" : "bad"}>{a.status === "connected" ? "Conectada" : "Expirada: reconecte"}</Badge>
                  </span>
                  <span className="flex flex-wrap items-start gap-2">
                  <ActionButton
                    action={importListingsAction.bind(null, a.id)}
                    className="btn btn-sm"
                    pendingLabel="Importando…"
                    confirm="Importar os anúncios ativos e pausados desta conta? Cada um vira um produto no app (ou é vinculado pelo SKU). Nada é alterado no marketplace."
                  >
                    Importar anúncios
                  </ActionButton>
                  <ActionButton action={disconnectAccountAction.bind(null, a.id)} className="btn btn-sm btn-danger" confirm="Desconectar esta conta? Os anúncios continuam no marketplace, mas o app para de sincronizar.">
                    Desconectar
                  </ActionButton>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4">
              <ActionButton action={syncOrdersAction} className="btn" pendingLabel="Sincronizando…">
                Sincronizar pedidos agora
              </ActionButton>
            </div>
          </>
        )}
      </section>

      <section className="card mb-6 p-5">
        <h2 className="font-semibold">Agente de IA</h2>
        <dl className="mt-3 grid grid-cols-[110px_1fr] sm:grid-cols-[160px_1fr] gap-y-2">
          <dt className="text-muted">Chave da API</dt>
          <dd>{config.hasAiKey ? <Badge tone="good">Configurada</Badge> : <Badge tone="bad">Ausente: defina ANTHROPIC_API_KEY no .env</Badge>}</dd>
          <dt className="text-muted">Modelo</dt>
          <dd className="font-mono text-xs">{config.aiModel}</dd>
          <dt className="text-muted">Esforço de raciocínio</dt>
          <dd className="font-mono text-xs">{config.aiEffort}</dd>
        </dl>

        <h3 className="mt-5 mb-2 font-medium">Autonomia para publicar</h3>
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ["approval", "Com a minha aprovação", "O agente monta e revisa. Você aprova e o anúncio vai ao ar."],
              ["auto", "Automático", "O agente publica sozinho quando a própria revisão aprova sem bloqueios."],
            ] as const
          ).map(([value, title, text]) => (
            <div key={value} className={`rounded-xl border p-4 ${mode === value ? "border-ink" : "border-line"}`}>
              <p className="font-medium">{title}</p>
              <p className="mt-0.5 mb-3 text-xs text-muted">{text}</p>
              {mode === value ? (
                <Badge tone="good">Em uso</Badge>
              ) : (
                <ActionButton action={setAutonomyAction.bind(null, value)} className="btn btn-sm">
                  Usar este modo
                </ActionButton>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
