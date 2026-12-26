import type { MarketplaceAdapter } from "./types";

const CATEGORIES = [
  { id: "SIM-ELETRONICOS", name: "Eletrônicos", words: ["fone", "cabo", "carregador", "celular", "usb", "bluetooth", "led"] },
  { id: "SIM-CASA", name: "Casa e Decoração", words: ["mesa", "cadeira", "luminária", "tapete", "cozinha", "panela"] },
  { id: "SIM-MODA", name: "Moda e Acessórios", words: ["camiseta", "tênis", "bolsa", "relógio", "óculos", "calça"] },
  { id: "SIM-FERRAMENTAS", name: "Ferramentas", words: ["chave", "furadeira", "parafuso", "alicate", "broca"] },
  { id: "SIM-OUTROS", name: "Outros", words: [] },
];

/**
 * Marketplace de demonstração: aceita qualquer anúncio válido sem sair do
 * servidor. Serve para testar o fluxo completo antes de conectar uma conta real.
 */
export const simulador: MarketplaceAdapter = {
  id: "simulador",
  name: "Simulador",
  listingTypes: [
    { id: "classico", name: "Clássico" },
    { id: "premium", name: "Premium" },
  ],
  async predictCategory(_account, title) {
    const t = title.toLowerCase();
    const hits = CATEGORIES.filter((c) => c.words.some((w) => t.includes(w)));
    return (hits.length ? hits : [CATEGORIES[CATEGORIES.length - 1]]).map((c) => ({
      category_id: c.id,
      category_name: c.name,
    }));
  },
  async getCategoryInfo(_account, categoryId) {
    const c = CATEGORIES.find((x) => x.id === categoryId);
    if (!c) throw new Error(`Categoria ${categoryId} não existe no simulador.`);
    return {
      id: c.id,
      name: c.name,
      max_title_length: 60,
      attributes: [
        { id: "BRAND", name: "Marca", required: true, value_type: "string" },
        { id: "MODEL", name: "Modelo", required: true, value_type: "string" },
        { id: "COLOR", name: "Cor", required: false, value_type: "string" },
      ],
    };
  },
  async validate(_account, p) {
    const errors: string[] = [];
    if (!p.title.trim()) errors.push("Título vazio.");
    if (p.title.length > 60) errors.push(`Título com ${p.title.length} caracteres (máximo 60).`);
    if (!CATEGORIES.some((c) => c.id === p.category_id)) errors.push("Categoria inválida.");
    if (p.price_cents <= 0) errors.push("Preço deve ser maior que zero.");
    if (p.stock <= 0) errors.push("Sem estoque para publicar.");
    if (!p.image_files.length) errors.push("O anúncio precisa de pelo menos uma imagem.");
    for (const req of ["BRAND", "MODEL"]) {
      if (!p.attributes.some((a) => a.id === req && a.value.trim())) errors.push(`Atributo obrigatório ausente: ${req}.`);
    }
    return { ok: errors.length === 0, errors };
  },
  async publish(account, p) {
    const v = await this.validate(account, p);
    if (!v.ok) throw new Error(v.errors.join(" "));
    const id = `SIM${Date.now()}${Math.floor(Math.random() * 90 + 10)}`;
    return { external_id: id, permalink: "", status: "active" };
  },
  async update() {},
  async fetchOrders() {
    return [];
  },
  // Três anúncios "já existentes" na loja de teste, para experimentar a importação.
  async listRemoteListings() {
    const base = { permalink: "", category_id: "SIM-CASA", listing_type: "classico", condition: "new" as const, gtin: "", warranty: "90 dias", picture_urls: [], has_variations: false };
    return [
      { ...base, external_id: "SIM-LOJA-001", title: "Luminária de Mesa LED Articulada", status: "active", price_cents: 12990, stock: 14, sku: "LOJA-LUM-01", attributes: [{ id: "BRAND", value: "Lumi" }, { id: "MODEL", value: "Flex" }] },
      { ...base, external_id: "SIM-LOJA-002", title: "Jogo de Panelas Antiaderente 5 Peças", status: "paused", price_cents: 24900, stock: 0, sku: "", attributes: [{ id: "BRAND", value: "Cozinha+" }, { id: "MODEL", value: "P5" }] },
      { ...base, external_id: "SIM-LOJA-003", title: "Camiseta Básica Algodão (várias cores)", category_id: "SIM-MODA", status: "active", price_cents: 4990, stock: 30, sku: "LOJA-CAM", attributes: [], has_variations: true },
    ];
  },
  async fetchRemoteDescription(_account, externalId) {
    return `Descrição do anúncio ${externalId} que já estava na loja de teste.`;
  },
};
