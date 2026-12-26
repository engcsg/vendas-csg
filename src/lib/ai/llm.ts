import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage, BetaMessageParam, BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { config } from "../config";

export type LlmRequest = {
  system: string;
  messages: BetaMessageParam[];
  tools: BetaTool[];
  onText?: (delta: string) => void;
  signal?: AbortSignal;
};

/** Fronteira com o modelo. Os testes trocam esta implementação por uma roteirizada. */
export interface Llm {
  run(req: LlmRequest): Promise<BetaMessage>;
}

let client: Anthropic | undefined;

export const claude: Llm = {
  async run(req) {
    if (!config.hasAiKey) {
      throw new Error("A IA não está configurada. Defina ANTHROPIC_API_KEY no arquivo .env do servidor e reinicie o app.");
    }
    client ??= new Anthropic();
    const stream = client.beta.messages.stream(
      {
        model: config.aiModel,
        max_tokens: 32000,
        // O prompt de sistema e as ferramentas são estáveis entre turnos: o cache reduz custo e latência.
        system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
        tools: req.tools,
        messages: req.messages,
        output_config: { effort: config.aiEffort },
        // Se o modelo principal recusar por política, a API tenta o modelo substituto na mesma chamada.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      },
      { signal: req.signal },
    );
    if (req.onText) stream.on("text", req.onText);
    return stream.finalMessage();
  },
};
