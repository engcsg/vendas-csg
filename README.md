# Vendas CSG

Sistema web para cadastrar produtos e deixar a gestão de vendas em marketplaces com um agente de IA: estoque, publicação de anúncios, acompanhamento de pedidos e painel de vendas. Começa com o Mercado Livre (API oficial, sem integradores) e foi desenhado para receber um conector por marketplace.

## O que o app faz

- **Produtos**: cadastro com fotos, preço, custo, estoque, estoque mínimo e características.
- **Anúncios**: um rascunho por produto e marketplace. O agente monta título, categoria, atributos e descrição, revisa tudo e publica.
- **Estoque central**: toda venda, cancelamento ou ajuste passa por um único ponto e é replicado nos anúncios. Estoque zerado pausa o anúncio; reposição reativa.
- **Pedidos e painel de vendas**: faturamento, pedidos pagos, ticket médio, lucro estimado, mais vendidos e o que precisa de atenção.
- **Agente de IA**: conversa com acesso às ferramentas do sistema, memória permanente, skills (procedimentos que ele mesmo pode escrever) e tarefas em segundo plano.
- **Fluxos**: automações no estilo n8n (gatilho manual, agendado por cron ou por evento; etapas de ação, agente, condição e notificação), com editor visual. O agente também cria e altera fluxos.

### Modo de aprovação

Em **Configurações** você escolhe como o agente publica:

- **Com aprovação** (padrão): o agente revisa e deixa o anúncio esperando o seu aval.
- **Automático**: o agente publica sozinho quando a revisão não encontra bloqueios.

Um anúncio com bloqueio na revisão nunca é publicado pelo agente.

## Rodar na VPS

O app é um único processo Node com um arquivo SQLite. Em uso normal ocupa cerca de 100 MB de memória. Roda direto no sistema com systemd, sem contêiner.

Requisitos: Ubuntu ou Debian, Node.js 22, e um domínio apontando para o IP da VPS (portas 80 e 443 abertas).

```bash
# 1. Dependências do sistema (Node 22, compilador para o SQLite e o Caddy para o HTTPS)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
sudo apt-get install -y nodejs build-essential python3 git caddy

# 2. Usuário do serviço e código
sudo useradd --system --home /opt/vendas-csg --shell /usr/sbin/nologin vendas
sudo git clone https://github.com/engcsg/vendas-csg.git /opt/vendas-csg
sudo chown -R vendas:vendas /opt/vendas-csg
cd /opt/vendas-csg

# 3. Configuração
sudo -u vendas cp .env.example .env
sudo -u vendas nano .env          # preencha os valores (veja abaixo)
sudo chmod 600 .env

# 4. Build
sudo -u vendas npm ci
sudo -u vendas npm run build

# 5. Serviço
sudo cp deploy/vendas-csg.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now vendas-csg

# 6. HTTPS: troque o domínio em deploy/Caddyfile e instale
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

O Caddy emite o certificado HTTPS sozinho. Se você já usa nginx, basta um `proxy_pass http://127.0.0.1:3000` no lugar dele.

- **Dados**: banco e imagens ficam em `/var/lib/vendas-csg` (o `DATA_DIR` do `.env`). Use sempre um caminho absoluto fora da pasta do código.
- **Logs**: `journalctl -u vendas-csg -f`
- **Atualizar**: `cd /opt/vendas-csg && sudo -u vendas git pull && sudo -u vendas npm ci && sudo -u vendas npm run build && sudo systemctl restart vendas-csg`
- **Backup**: copie `/var/lib/vendas-csg` (arquivo `vendas.db` e a pasta `uploads`).

### Alternativa com Docker (opcional)

Quem preferir contêiner pode usar o `Dockerfile` e o `docker-compose.yml` do repositório: preencha o `.env` (incluindo `APP_DOMAIN`) e rode `docker compose up -d --build`. Os dados ficam no volume `dados`.

### Variáveis do `.env`

| Variável | Para que serve |
|---|---|
| `APP_URL` | URL pública completa, por exemplo `https://vendas.seudominio.com.br`. |
| `ADMIN_PASSWORD` | Senha de entrada no painel. |
| `SESSION_SECRET` | Segredo da sessão. Gere com `openssl rand -hex 32`. |
| `ANTHROPIC_API_KEY` | Chave da API da Anthropic (Claude). Sem ela o app funciona, mas o agente não. |
| `AI_MODEL` | Modelo do agente. Padrão `claude-fable-5-2`. |
| `AI_EFFORT` | Esforço de raciocínio: `low`, `medium`, `high` (padrão), `xhigh` ou `max`. |
| `MELI_APP_ID` / `MELI_CLIENT_SECRET` | Credenciais do seu aplicativo no Mercado Livre. |
| `DATA_DIR` | Pasta do banco e das imagens. Na VPS: `/var/lib/vendas-csg`. |
| `APP_DOMAIN` | Só no Docker Compose: domínio da VPS, sem `https://`. |

Sobre o modelo: o `claude-fable-5-2` exige retenção de dados de 30 dias na conta da Anthropic (não funciona com retenção zero). O app pede o fallback automático do servidor, então quando o Fable recusa um pedido outro modelo Claude responde no lugar.

## Conectar o Mercado Livre

1. Crie um aplicativo em <https://developers.mercadolivre.com.br/devcenter>.
2. No aplicativo, informe:
   - **Redirect URI**: `${APP_URL}/api/oauth/mercadolivre/callback`
   - **URL de notificações**: `${APP_URL}/api/webhooks/mercadolivre`, com o tópico `orders_v2`
   - Permissões de leitura e escrita para publicar e ler pedidos.
3. Copie o App ID e a Secret Key para `MELI_APP_ID` e `MELI_CLIENT_SECRET` e reinicie o app (`sudo systemctl restart vendas-csg`).
4. No app, abra **Configurações** e clique em **Conectar conta** no Mercado Livre. A autorização acontece na página do Mercado Livre.

Os pedidos chegam por notificação e também por uma sincronização periódica.

> O conector do Mercado Livre foi escrito a partir da API oficial, mas ainda não foi exercitado com uma conta real. Faça o primeiro anúncio com um produto de teste e acompanhe o resultado.

## Testar sem conta de marketplace

Em **Configurações**, ative o **Simulador**. Ele se comporta como um marketplace: aceita publicação e tem o botão **Simular uma venda** no anúncio, que gera um pedido, baixa o estoque e alimenta o painel. Serve para conhecer o fluxo inteiro antes de ligar a conta real.

## Desenvolvimento

```bash
npm install
cp .env.example .env    # para rodar local: APP_URL=http://localhost:3000 e DATA_DIR=./data
npm run dev
```

- `npm test`: testes do núcleo (fluxo de anúncio com modelo simulado, estoque, pedidos, fluxos).
- `npm run typecheck` e `npm run lint`.
- `npm run build`: build de produção.

Stack: Next.js 16, TypeScript, SQLite (better-sqlite3), Tailwind, SDK da Anthropic.

### Onde fica cada coisa

| Pasta | Conteúdo |
|---|---|
| `src/lib/marketplaces` | Conectores. `types.ts` tem o contrato `MarketplaceAdapter`. |
| `src/lib/services` | Regras de anúncio, publicação, estoque e pedidos. |
| `src/lib/ai` | Agente: laço de execução, ferramentas, tarefas em segundo plano. |
| `src/lib/workflows` | Motor de fluxos (gatilhos, etapas, cron, eventos). |
| `src/app/(app)` | Telas. |
| `src/app/api` | OAuth, webhooks, chat do agente e verificação de saúde. |

### Adicionar um marketplace

1. Crie `src/lib/marketplaces/<nome>.ts` implementando `MarketplaceAdapter` (categoria, validação, publicação, atualização de estoque/preço/status e leitura de pedidos), usando a API oficial do canal.
2. Registre o conector em `src/lib/marketplaces/index.ts`.
3. Se o canal usa OAuth e notificações, crie as rotas em `src/app/api/oauth/<nome>` e `src/app/api/webhooks/<nome>`, no molde das do Mercado Livre.

O estoque, os pedidos, o agente e os fluxos já trabalham com qualquer conector registrado.
