import { getIaConfig } from "./config";
import { MODELOS_GEMINI, MODELO_AUTO } from "./modelos-gemini";

export class IaError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; status?: string; code?: number };
};

export type ChamadaGeminiOpcoes = {
  system?: string;
  parts: GeminiPart[];
  json?: boolean;
  temperature?: number;
  /** Valida a resposta e permite trocar de modelo quando o conteúdo vier inválido. */
  validar?: (texto: string) => void;
  /** Tempo máximo por modelo antes de tentar o próximo. */
  timeoutMs?: number;
};

export type ChamadaGeminiResultado = {
  texto: string;
  modelo: string;
  modelosTentados: string[];
};

function mensagemErro(status: number, apiMsg: string): string {
  if (status === 400 && /api[ _-]?key/i.test(apiMsg)) {
    return "A chave da IA é inválida. Confira em Configurar IA.";
  }
  if (status === 401 || status === 403) {
    return "A chave da IA foi recusada (sem permissão). Confira em Configurar IA.";
  }
  if (status === 404) {
    return "Modelo de IA indisponível.";
  }
  if (status === 429) {
    return "Limite/sobrecarga da IA no momento.";
  }
  if (status === 503 || status === 500 || status === 504) {
    return "A IA está sobrecarregada ou lenta no momento.";
  }
  return `Falha ao consultar a IA (${status}). ${apiMsg}`.trim();
}

/** Ordem de tentativa: modelo fixo (se houver) e depois a cadeia automática. */
export function modelosCandidatos(modeloConfigurado: string): string[] {
  const cadeia = MODELOS_GEMINI.map((m) => m.id);
  const configurado = modeloConfigurado.trim();
  if (!configurado || configurado === MODELO_AUTO) return cadeia;
  return [configurado, ...cadeia.filter((id) => id !== configurado)];
}

function erroDeChave(status: number, data: GeminiResponse): IaError | null {
  const msg = data.error?.message ?? "";
  if (status === 401 || status === 403) {
    return new IaError(mensagemErro(status, msg), status);
  }
  if (status === 400 && /api[ _-]?key|apiKey|API key not valid/i.test(msg)) {
    return new IaError(mensagemErro(status, msg), status);
  }
  return null;
}

/**
 * Chama a API do Gemini com fallback automático entre modelos.
 * Troca de modelo em lentidão, timeout, 429, 5xx, modelo não encontrado ou
 * resposta vazia/inválida. Erros de chave inválida são imediatos.
 */
export async function chamarGeminiComModelo(
  opts: ChamadaGeminiOpcoes,
): Promise<ChamadaGeminiResultado> {
  const cfg = await getIaConfig();
  if (!cfg.apiKey) {
    throw new IaError(
      "A IA ainda não está configurada. Informe a chave do Gemini em Configurar IA.",
      400,
    );
  }

  const body = {
    ...(opts.system ? { systemInstruction: { parts: [{ text: opts.system }] } } : {}),
    contents: [{ role: "user", parts: opts.parts }],
    generationConfig: {
      temperature: opts.temperature ?? 0.3,
      ...(opts.json ? { responseMimeType: "application/json" } : {}),
    },
  };

  const candidatos = modelosCandidatos(cfg.model);
  const modelosTentados: string[] = [];
  const timeoutPorModelo = opts.timeoutMs ?? 70_000;
  const inicio = Date.now();
  const ORCAMENTO_TOTAL_MS = 245_000;
  let ultimoErro: IaError | null = null;

  for (const modelo of candidatos) {
    if (Date.now() - inicio > ORCAMENTO_TOTAL_MS - 5_000) break;
    modelosTentados.push(modelo);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelo,
    )}:generateContent`;

    let res: Response;
    try {
      const restante = ORCAMENTO_TOTAL_MS - (Date.now() - inicio);
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Math.min(timeoutPorModelo, Math.max(8_000, restante))),
      });
    } catch (e) {
      const motivo = e instanceof Error && e.name === "TimeoutError" ? "Tempo esgotado" : "Falha de rede";
      ultimoErro = new IaError(`${motivo} em ${modelo}.`, 504);
      continue;
    }

    const data = (await res.json().catch(() => ({}))) as GeminiResponse;

    if (!res.ok) {
      const erroChave = erroDeChave(res.status, data);
      if (erroChave) throw erroChave;

      ultimoErro = new IaError(
        mensagemErro(res.status, data.error?.message ?? data.error?.status ?? ""),
        res.status === 429 ? 429 : 502,
      );
      // 400 que não seja de modelo geralmente é erro do pedido: não adianta trocar.
      if (res.status === 400 && !/model|not found|unsupported|responseMimeType/i.test(data.error?.message ?? "")) {
        throw ultimoErro;
      }
      continue;
    }

    if (data.promptFeedback?.blockReason) {
      throw new IaError("A IA recusou processar o conteúdo enviado. Reformule o pedido.", 422);
    }

    const texto = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? "")
      .join("")
      .trim();

    if (!texto) {
      ultimoErro = new IaError(`O modelo ${modelo} não retornou texto.`, 502);
      continue;
    }

    if (opts.validar) {
      try {
        opts.validar(texto);
      } catch (e) {
        ultimoErro = e instanceof IaError ? e : new IaError("Resposta da IA em formato inesperado.", 502);
        continue;
      }
    }

    return { texto, modelo, modelosTentados };
  }

  throw (
    ultimoErro ??
    new IaError("Não foi possível consultar a IA em nenhum dos modelos alternativos.", 503)
  );
}

export async function chamarGemini(opts: ChamadaGeminiOpcoes): Promise<string> {
  const r = await chamarGeminiComModelo(opts);
  return r.texto;
}

export function lerJson(texto: string): Record<string, unknown> {
  const limpo = texto
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "")
    .trim();
  try {
    return JSON.parse(limpo) as Record<string, unknown>;
  } catch {
    const i = limpo.indexOf("{");
    const j = limpo.lastIndexOf("}");
    if (i >= 0 && j > i) {
      try {
        return JSON.parse(limpo.slice(i, j + 1)) as Record<string, unknown>;
      } catch {
        /* cai no erro abaixo */
      }
    }
    throw new IaError("A IA devolveu um formato inesperado. Tente gerar novamente.", 502);
  }
}
