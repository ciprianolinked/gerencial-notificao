import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { condominios, documentosEmitidos } from "@/db/schema";
import { BancoIndisponivel } from "@/components/BancoIndisponivel";
import { ControleManager } from "@/components/ControleManager";
import type { ControleItem } from "@/components/ControleManager";
import { Hero } from "@/components/Hero";
import { verificarBanco } from "@/lib/banco";
import { getEmailConfig } from "@/lib/email";
import { modeloFabrica } from "@/lib/modelos";
import { normalizarDocumento } from "@/lib/padrao-documento";
import type { SituacaoRecurso, StatusDoc, TipoDoc } from "@/lib/types";
import {
  assuntoDe,
  isSituacaoRecurso,
  isStatus,
  isTipo,
  sanitizeDoc,
  unidadeDe,
} from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Controle de Envios e Prazos · Gerencial" };

export default async function ControlePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const banco = await verificarBanco();
  if (!banco.ok) return <BancoIndisponivel status={banco} />;

  const sp = await searchParams;
  const prazoParam = typeof sp.prazo === "string" ? sp.prazo : undefined;

  const [rows, condos, emailCfg] = await Promise.all([
    db
      .select({
        id: documentosEmitidos.id,
        tipo: documentosEmitidos.tipo,
        numero: documentosEmitidos.numero,
        condominioId: documentosEmitidos.condominioId,
        condominioNome: documentosEmitidos.condominioNome,
        assunto: documentosEmitidos.assunto,
        status: documentosEmitidos.status,
        enviadoEm: documentosEmitidos.enviadoEm,
        prazoDias: documentosEmitidos.prazoDias,
        prazoLimite: documentosEmitidos.prazoLimite,
        meioEnvio: documentosEmitidos.meioEnvio,
        situacaoRecurso: documentosEmitidos.situacaoRecurso,
        observacaoEnvio: documentosEmitidos.observacaoEnvio,
        alertaEnviadoEm: documentosEmitidos.alertaEnviadoEm,
        dados: documentosEmitidos.dados,
        criadoEm: documentosEmitidos.criadoEm,
        atualizadoEm: documentosEmitidos.atualizadoEm,
      })
      .from(documentosEmitidos)
      .orderBy(desc(documentosEmitidos.atualizadoEm))
      .limit(500),
    db
      .select({ id: condominios.id, nome: condominios.nome })
      .from(condominios)
      .orderBy(condominios.nome),
    getEmailConfig(),
  ]);

  const itens: ControleItem[] = rows
    .filter((r) => isTipo(r.tipo))
    .map((r) => {
      const tipo = r.tipo as TipoDoc;
      const d = normalizarDocumento(sanitizeDoc(r.dados, modeloFabrica(tipo, "")), tipo);
      return {
        id: r.id,
        tipo,
        numero: r.numero,
        condominioId: r.condominioId,
        condominioNome: r.condominioNome || d.condominio,
        unidade: unidadeDe(d),
        assunto: r.assunto || assuntoDe(d),
        valor: d.destaque.ativo ? d.destaque.value : "",
        status: (isStatus(r.status) ? r.status : "rascunho") as StatusDoc,
        enviadoEm: r.enviadoEm?.toISOString() ?? null,
        prazoDias: r.prazoDias ?? null,
        prazoLimite: r.prazoLimite?.toISOString() ?? null,
        meioEnvio: r.meioEnvio ?? null,
        situacaoRecurso: (isSituacaoRecurso(r.situacaoRecurso)
          ? r.situacaoRecurso
          : tipo === "comunicado"
            ? "informativo"
            : "aguardando") as SituacaoRecurso,
        observacaoEnvio: r.observacaoEnvio ?? null,
        alertaEnviadoEm: r.alertaEnviadoEm?.toISOString() ?? null,
        criadoEm: r.criadoEm.toISOString(),
        atualizadoEm: r.atualizadoEm.toISOString(),
      };
    });

  return (
    <>
      <Hero
        compact
        eyebrow="Governança condominial · controle de envios"
        titulo="Controle de envios, prazos de recurso e alertas."
        texto="Acompanhe a data de envio de todas as notificações, multas e comunicados, receba alertas quando o prazo de defesa vencer e aplique a multa diretamente com 1 clique."
        bullets={[
          "Notificação, Multa e Comunicado",
          `Alertas para ${emailCfg.supervisora} (${emailCfg.destino})`,
          "Conversão direta de notificação vencida em multa",
        ]}
      />
      <ControleManager
        itensIniciais={itens}
        condominios={condos}
        emailDestino={emailCfg.destino}
        supervisora={emailCfg.supervisora}
        emailConfigurado={emailCfg.configurado}
        filtroPrazoInicial={prazoParam}
      />
    </>
  );
}
