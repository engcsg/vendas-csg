import type { Metadata } from "next";
import localFont from "next/font/local";
import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { StockDemo } from "@/components/stock-demo";
import painel from "./painel-demonstracao.png";

const archivo = localFont({ src: "./fonts/archivo-semiexpanded-700.woff2", weight: "700", variable: "--font-archivo" });

export const metadata: Metadata = {
  title: "Hub de Vendas SSE: estoque, anúncios e pedidos de marketplaces",
  description: "Sistema em desenvolvimento para gerir produtos, estoque, anúncios e pedidos de marketplaces em um só lugar, começando pelo Mercado Livre.",
};

const STEPS = [
  { title: "Cadastre o produto", text: "Fotos, preço, custo, estoque e características entram uma única vez." },
  { title: "O agente de IA monta o anúncio", text: "Ele propõe título, categoria, atributos e descrição a partir do que está no cadastro." },
  { title: "O anúncio passa por revisão", text: "O que falta ou está errado aparece como bloqueio. Um anúncio com bloqueio não é publicado pelo agente." },
  { title: "Você aprova e ele vai ao ar", text: "A aprovação é o padrão. Se preferir, libere a publicação automática nas configurações." },
  { title: "Cada venda atualiza o estoque", text: "O saldo muda em todos os anúncios do produto. Zerou, o anúncio pausa. Repôs, ele volta." },
];

const STATUS = [
  { title: "Funcionando", items: ["Cadastro de produtos e fotos", "Estoque central", "Painel de vendas e pedidos", "Fluxos de automação", "Simulador de marketplace para testes"] },
  { title: "Em integração e testes", items: ["Conexão com o Mercado Livre", "Publicação e importação de anúncios", "Recebimento de pedidos", "Agente de IA com anúncios reais"] },
  { title: "Planejado", items: ["Outros marketplaces, um conector para cada", "Anúncios com variações"] },
];

const ACCESS = [
  { title: "Autorização", text: "O vendedor autoriza a conexão na página do próprio Mercado Livre. A senha dele não passa pelo Hub." },
  { title: "Anúncios", text: "Leitura e escrita, para publicar, importar e manter preço, estoque e situação em dia." },
  { title: "Pedidos", text: "Usados para registrar a venda, baixar o estoque e compor o painel." },
  { title: "Inteligência artificial", text: "O agente usa o Claude, da Anthropic, e recebe os dados de produtos, anúncios e pedidos de que precisa para cada tarefa." },
];

const H2 = "font-display text-[28px] leading-[1.15] tracking-[-0.02em] text-balance text-pine sm:text-4xl";
const WRAP = "mx-auto max-w-6xl px-5 sm:px-8";

/** Página pública. Só afirme aqui o que o sistema faz de verdade: ela é o link de demonstração do cadastro no Mercado Livre. */
export default function HomePage() {
  return (
    <div className={`${archivo.variable} bg-white text-base leading-relaxed text-ink [&_:focus-visible]:outline-3 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-accent`}>
      <header className="bg-mint">
        <div className={`${WRAP} flex h-18 items-center justify-between gap-4 text-pine`}>
          <Logo size={34} />
          <Link href="/painel" prefetch={false} className="-mr-4 flex h-11 items-center rounded-lg px-4 font-medium hover:bg-white/60">
            Entrar
          </Link>
        </div>
      </header>

      <main>
      <div className="bg-mint">
        <div className={`${WRAP} grid items-center gap-12 pt-8 pb-16 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-16 lg:pt-14 lg:pb-24`}>
          <div>
            <h1 className="font-display text-[38px] leading-[1.06] tracking-[-0.03em] text-balance text-pine sm:text-6xl">Vendeu em um canal, o estoque muda em todos.</h1>
            <p className="mt-6 max-w-[52ch] text-lg text-pine">
              O Hub de Vendas SSE reúne produtos, estoque, anúncios e pedidos de marketplaces em um só sistema. Está em desenvolvimento e começa pelo Mercado Livre.
            </p>
            <a href="#como-funciona" className="mt-8 inline-flex h-12 items-center rounded-lg bg-pine px-6 font-medium text-white hover:bg-accent">
              Ver como funciona
            </a>
          </div>
          <StockDemo />
        </div>
      </div>

      <section id="como-funciona" className={`${WRAP} grid gap-10 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16 lg:py-24`}>
        <h2 className={H2}>Do cadastro à venda</h2>
        <ol className="flex flex-col gap-8">
          {STEPS.map((s, i) => (
            <li key={s.title} className="grid grid-cols-[2.5rem_1fr] sm:grid-cols-[3.5rem_1fr]">
              <span aria-hidden="true" className="num font-display text-2xl leading-tight text-accent">
                {i + 1}
              </span>
              <div>
                <h3 className="text-xl leading-tight font-semibold text-pine">{s.title}</h3>
                <p className="mt-1.5 max-w-[60ch] text-muted">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-pine pt-16 lg:pt-24">
        <div className={WRAP}>
          <div className="grid gap-5 lg:grid-cols-2 lg:items-end lg:gap-16">
            <h2 className={`${H2} text-white!`}>As vendas de todos os canais em um painel</h2>
            <p className="max-w-[56ch] text-mint">Faturamento, pedidos, ticket médio, lucro estimado depois das tarifas e o que precisa de atenção. Tela real do sistema, com dados de teste.</p>
          </div>
          <Image
            src={painel}
            sizes="(min-width: 1152px) 1088px, (min-width: 640px) 100vw, 512px"
            alt="Painel de vendas com faturamento, pedidos pagos, ticket médio, lucro estimado, gráfico por dia e produtos mais vendidos, preenchido com dados de teste"
            className="mt-10 h-80 w-full rounded-t-xl object-cover object-[55%_0] sm:h-auto lg:mt-14"
          />
        </div>
      </section>

      <section className={`${WRAP} py-16 lg:py-24`}>
        <h2 className={H2}>Em que ponto o projeto está</h2>
        <div className="mt-10 grid gap-10 md:grid-cols-3">
          {STATUS.map((s) => (
            <div key={s.title}>
              <h3 className="text-xl font-semibold text-pine">{s.title}</h3>
              <ul className="mt-3 flex flex-col gap-2 text-muted">
                {s.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-mist">
        <div className={`${WRAP} grid gap-10 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16 lg:py-24`}>
          <div>
            <h2 className={H2}>O que o Hub acessa na conta do Mercado Livre</h2>
            <p className="mt-4 max-w-[46ch] text-muted">A conexão usa a API oficial, sem intermediários.</p>
          </div>
          <dl className="grid gap-8 sm:grid-cols-2">
            {ACCESS.map((a) => (
              <div key={a.title}>
                <dt className="text-lg font-semibold text-pine">{a.title}</dt>
                <dd className="mt-1.5 text-muted">{a.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      </main>

      <footer className={`${WRAP} flex flex-col gap-6 py-10 sm:flex-row sm:items-start sm:justify-between`}>
        <div className="text-pine">
          <Logo size={34} />
        </div>
        <p className="max-w-[56ch] text-sm text-muted">
          Projeto independente em desenvolvimento, com acesso restrito. Não é um produto do Mercado Livre nem tem vínculo com a empresa. Mercado Livre é marca do seu titular.
        </p>
      </footer>
    </div>
  );
}
