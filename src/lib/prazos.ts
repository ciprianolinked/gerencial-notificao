import type { DocData, SituacaoRecurso, StatusDoc, TipoDoc } from "./types";

const TZ = "America/Sao_Paulo";
const DIA_MS = 86_400_000;

/** Formata Date/ISO para o input type="date" (YYYY-MM-DD) no fuso de Brasília. */
export function formatarDataInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "";
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = partes.find((p) => p.type === "year")?.value ?? "";
  const m = partes.find((p) => p.type === "month")?.value ?? "";
  const day = partes.find((p) => p.type === "day")?.value ?? "";
  return y && m && day ? `${y}-${m}-${day}` : "";
}

/** Converte YYYY-MM-DD em Date (meio-dia UTC = 09h BRT) para evitar virada de dia por fuso. */
export function parseDataInput(valor: string | null | undefined): Date | null {
  if (!valor || typeof valor !== "string") return null;
  const limpo = valor.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(limpo);
  if (m) {
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 15, 0, 0));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const parsed = new Date(limpo);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Soma dias corridos preservando o horário de referência em BRT. */
export function calcularPrazoLimite(enviadoEm: Date | string, prazoDias: number): Date {
  const baseStr = formatarDataInput(enviadoEm);
  const base = parseDataInput(baseStr) ?? (typeof enviadoEm === "string" ? new Date(enviadoEm) : enviadoEm);
  const dias = Math.max(0, Math.min(365, Math.round(prazoDias)));
  return new Date(base.getTime() + dias * DIA_MS);
}

/** Extrai o prazo em dias do campo "Prazo..." ou do texto do documento (padrão: 5d notificação, 10d multa). */
export function extrairPrazoDias(doc: DocData, tipo: TipoDoc): number | null {
  if (tipo === "comunicado") return null;
  const campoPrazo = doc.campos.find((c) => /prazo/i.test(c.label) && c.value.trim());
  if (campoPrazo) {
    const m = /(\d{1,3})/.exec(campoPrazo.value);
    if (m) {
      const n = Number(m[1]);
      if (n > 0 && n <= 180) return n;
    }
  }
  const mCorpo = /prazo\s+de\s+(\d{1,3})\b/i.exec(doc.corpo);
  if (mCorpo) {
    const n = Number(mCorpo[1]);
    if (n > 0 && n <= 180) return n;
  }
  return tipo === "notificacao" ? 5 : 10;
}

export type EstadoPrazo =
  | "vencido"
  | "vence_hoje"
  | "vence_breve"
  | "no_prazo"
  | "concluido"
  | "nao_enviado"
  | "sem_prazo";

export type AvaliacaoPrazo = {
  estado: EstadoPrazo;
  diasRestantes: number | null;
  rotulo: string;
  acaoSugerida: string;
};

function diaUtcDe(d: Date | string): number {
  const s = formatarDataInput(d);
  const [y, m, day] = s.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, day || 1);
}

/** Avalia se uma notificação, multa ou comunicado está no prazo, vencendo ou vencido. */
export function avaliarPrazo(item: {
  tipo: TipoDoc;
  status: StatusDoc;
  enviadoEm: Date | string | null;
  prazoLimite: Date | string | null;
  situacaoRecurso: SituacaoRecurso | string;
}): AvaliacaoPrazo {
  if (item.tipo === "comunicado") {
    if (item.status === "enviado") {
      return {
        estado: "concluido",
        diasRestantes: null,
        rotulo: "Comunicado enviado",
        acaoSugerida: "Informativo concluído",
      };
    }
    return {
      estado: "nao_enviado",
      diasRestantes: null,
      rotulo: item.status === "a_enviar" ? "Pronto para envio" : "Em rascunho",
      acaoSugerida: "Enviar aos moradores",
    };
  }

  if (["regularizado", "multa_aplicada", "encerrado"].includes(item.situacaoRecurso)) {
    const labels: Record<string, string> = {
      regularizado: "Regularizado",
      multa_aplicada: "Multa aplicada",
      encerrado: "Encerrado / cobrado",
    };
    return {
      estado: "concluido",
      diasRestantes: null,
      rotulo: labels[item.situacaoRecurso] ?? "Concluído",
      acaoSugerida: "Sem pendências",
    };
  }

  if (item.situacaoRecurso === "recurso_apresentado") {
    return {
      estado: "vence_breve",
      diasRestantes: null,
      rotulo: "Defesa / recurso em análise",
      acaoSugerida: "Analisar defesa apresentada",
    };
  }

  if (item.status !== "enviado") {
    return {
      estado: "nao_enviado",
      diasRestantes: null,
      rotulo: item.status === "a_enviar" ? "Pronto para envio" : "Em rascunho",
      acaoSugerida: "Registrar envio e data",
    };
  }

  if (!item.prazoLimite) {
    return {
      estado: "sem_prazo",
      diasRestantes: null,
      rotulo: "Enviado (sem prazo definido)",
      acaoSugerida: "Informar prazo de recurso",
    };
  }

  const hojeDia = diaUtcDe(new Date());
  const limiteDia = diaUtcDe(item.prazoLimite);
  const diff = Math.round((limiteDia - hojeDia) / DIA_MS);

  if (diff < 0) {
    const atraso = Math.abs(diff);
    return {
      estado: "vencido",
      diasRestantes: diff,
      rotulo: `Prazo vencido há ${atraso} dia${atraso === 1 ? "" : "s"}`,
      acaoSugerida:
        item.tipo === "notificacao"
          ? "Prazo de defesa encerrado — pronto para aplicar multa"
          : "Prazo de recurso encerrado — pronto para cobrança definitiva",
    };
  }
  if (diff === 0) {
    return {
      estado: "vence_hoje",
      diasRestantes: 0,
      rotulo: "Prazo vence hoje",
      acaoSugerida: "Acompanhar se haverá defesa até o fim do dia",
    };
  }
  if (diff <= 2) {
    return {
      estado: "vence_breve",
      diasRestantes: diff,
      rotulo: `Vence em ${diff} dia${diff === 1 ? "" : "s"}`,
      acaoSugerida: "Acompanhar encerramento do prazo",
    };
  }
  return {
    estado: "no_prazo",
    diasRestantes: diff,
    rotulo: `No prazo (${diff} dias restantes)`,
    acaoSugerida: "Aguardando manifestação do destinatário",
  };
}
