import type Database from "better-sqlite3";
import { WORKFLOW_TEMPLATES } from "./workflows/types";

const SKILLS: Array<{ name: string; description: string; content: string }> = [
  {
    name: "revisao-de-anuncio",
    description: "Checklist para revisar e montar um anúncio antes de publicar.",
    content: `# Revisão de anúncio

Objetivo: deixar o anúncio pronto para publicar, sem inventar dados do produto.

1. Leia o produto (get_product) e o rascunho atual, se houver.
2. Descubra a categoria (predict_category) e leia os atributos dela (get_category_attributes).
3. Título: comece por produto + marca + modelo + característica principal. Respeite o limite de caracteres da categoria. Sem preço, frete, "promoção", "oferta", caixa alta contínua ou símbolos.
4. Atributos: preencha todos os obrigatórios com dados reais do cadastro. Quando a categoria tem lista fechada de valores, use um valor da lista. Se faltar um dado obrigatório, registre como bloqueio em vez de chutar.
5. Descrição: texto corrido e honesto, com o que é, para que serve, especificações, conteúdo da embalagem e garantia. Sem links, telefone, e-mail ou menção a outros sites.
6. Preço: compare com o custo. Margem negativa depois de uma comissão estimada é bloqueio; margem muito apertada é alerta.
7. Estoque e imagens: sem estoque ou sem imagem é bloqueio.
8. Salve o rascunho melhorado (save_listing_draft), valide no marketplace (validate_listing) e só então registre o parecer (submit_listing_review).

Nota: 90+ pronto; 70 a 89 publicável com ressalvas; abaixo de 70 precisa de ajuste. Qualquer bloqueio implica veredito "needs_changes".`,
  },
  {
    name: "criar-fluxo",
    description: "Como montar um fluxo de automação (grafo de nós) com save_workflow.",
    content: `# Criar fluxo

Um fluxo é um grafo: { nodes: [...], edges: [...] }. Sempre começa por exatamente um gatilho.

Tipos de nó e config:
- trigger.manual: {}
- trigger.cron: { cron: "*/15 * * * *" } (5 campos, fuso de Brasília)
- trigger.event: { event: "order.created" | "product.created" | "stock.low" | "stock.changed" | "listing.reviewed" | "listing.published" | "listing.error" }
- action.tool: { tool: "<nome de ferramenta>", input: { ... } }
- action.agent: { prompt: "tarefa em linguagem natural" }
- action.notify: { title, message }
- logic.condition: { left, op, right } com op em ==, !=, >, >=, <, <=, contém, vazio, não vazio. Arestas saem com sourceHandle "true" ou "false".

Modelos: use {{trigger.campo}} para dados do gatilho e {{nodes.<id>.campo}} para a saída de um nó anterior.
Dê posições aos nós (x cresce 300 por etapa) para o editor visual ficar legível.
Crie o fluxo desativado quando ele publica, pausa ou altera preço, e avise o usuário para revisar e ativar.`,
  },
];

/** Dados iniciais: skills do agente e fluxos de exemplo. Roda uma única vez por banco. */
export function seed(db: Database.Database) {
  const done = db.prepare("SELECT value FROM settings WHERE key = 'seeded'").get();
  if (done) return;
  db.transaction(() => {
    const skill = db.prepare("INSERT OR IGNORE INTO agent_skills (name, description, content) VALUES (?, ?, ?)");
    for (const s of SKILLS) skill.run(s.name, s.description, s.content);
    const wf = db.prepare("INSERT INTO workflows (name, description, enabled, graph_json, created_by) VALUES (?, ?, ?, ?, 'sistema')");
    for (const w of WORKFLOW_TEMPLATES) wf.run(w.name, w.description, w.enabled ? 1 : 0, JSON.stringify(w.graph));
    db.prepare("INSERT INTO settings (key, value) VALUES ('seeded', '1')").run();
    db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('autonomy', 'approval')").run();
  })();
}
