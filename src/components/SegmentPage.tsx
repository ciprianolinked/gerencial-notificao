import { and, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { condominioDocumentos, condominios, documentosEmitidos, modelosPadrao } from "@/db/schema";
import { ehUuid } from "@/lib/api";
import { verificarBanco } from "@/lib/banco";
import { getIaConfig } from "@/lib/config";
import { BancoIndisponivel } from "./BancoIndisponivel";
import { dataCurta, dataPorExtenso } from "@/lib/format";
import { modeloFabrica, resolverModelo } from "@/lib/modelos";
import { normalizarDocumento } from "@/lib/padrao-documento";
import { extrairPrazoDias } from "@/lib/prazos";
import type { SituacaoRecurso, StatusDoc, TipoDoc, TipoEntidade } from "@/lib/types";
import {
  SEGMENTOS,
  assuntoDe,
  campoValor,
  destinatarioDe,
  destinatarioPorEntidade,
  emailDestinatarioDe,
  inferirTipoEntidade,
  isSituacaoRecurso,
  isStatus,
  isTipoEntidade,
  normalizarTexto,
  sanitizeDoc,
  unidadeDe,
} from "@/lib/types";
import { Hero } from "./Hero";
import { SegmentWorkspace } from "./SegmentWorkspace";
import type { SalvoItem } from "./SegmentWorkspace";

export async function SegmentPage({
  tipo,
  searchParams,
}: {
  tipo: TipoDoc;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const seg = SEGMENTOS[tipo];
  const sp = await searchParams;
  const novoParam = sp.novo === "1" || sp.novo === "true";
  const origemParam =
    tipo === "multa" && typeof sp.origem === "string" && ehUuid(sp.origem) ? sp.origem : null;
  // ?novo=1 força um rascunho limpo, mesmo que a URL anterior tivesse ?id=.
  const idParam = !novoParam && typeof sp.id === "string" && ehUuid(sp.id) ? sp.id : null;
  const hoje = dataPorExtenso();

  const banco = await verificarBanco();
  if (!banco.ok) return <BancoIndisponivel status={banco} />;

  const [condos, modeloRow, salvos, selecionado, origemRow, ia, [{ totalDocs }]] =
    await Promise.all([
      db
        .select({
          id: condominios.id,
          nome: condominios.nome,
          tipoEntidade: condominios.tipoEntidade,
          cnpj: condominios.cnpj,
          endereco: condominios.endereco,
          cidade: condominios.cidade,
          uf: condominios.uf,
          sindico: condominios.sindico,
          gestor: condominios.gestor,
          logoMime: condominios.logoMime,
          logoEm: condominios.logoEm,
        })
        .from(condominios)
        .orderBy(condominios.nome),
      db.select().from(modelosPadrao).where(eq(modelosPadrao.tipo, tipo)).limit(1),
      db
        .select({
          id: documentosEmitidos.id,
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
          criadoEm: documentosEmitidos.criadoEm,
          atualizadoEm: documentosEmitidos.atualizadoEm,
          dados: documentosEmitidos.dados,
        })
        .from(documentosEmitidos)
        .where(eq(documentosEmitidos.tipo, tipo))
        .orderBy(desc(documentosEmitidos.atualizadoEm))
        .limit(300),
      idParam
        ? db
            .select()
            .from(documentosEmitidos)
            .where(and(eq(documentosEmitidos.id, idParam), eq(documentosEmitidos.tipo, tipo)))
            .limit(1)
        : Promise.resolve([]),
      origemParam
        ? db
            .select()
            .from(documentosEmitidos)
            .where(
              and(eq(documentosEmitidos.id, origemParam), eq(documentosEmitidos.tipo, "notificacao")),
            )
            .limit(1)
        : Promise.resolve([]),
      getIaConfig(),
      db.select({ totalDocs: count() }).from(condominioDocumentos),
    ]);

  const condosOpts = condos.map((c) => {
    const tipoEntidade: TipoEntidade = isTipoEntidade(c.tipoEntidade)
      ? c.tipoEntidade
      : inferirTipoEntidade(c.nome);
    return {
      id: c.id,
      nome: c.nome,
      tipoEntidade,
      cnpj: c.cnpj,
      endereco: c.endereco,
      cidade: c.cidade,
      uf: c.uf,
      sindico: c.sindico,
      gestor: c.gestor,
      logoUrl: c.logoMime ? `/api/condominios/${c.id}/logo?v=${c.logoEm?.getTime() ?? 0}` : null,
    };
  });

  const modelo = resolverModelo(tipo, modeloRow[0]?.dados, hoje);
  const row = selecionado[0];
  let inicial = row
    ? {
        id: row.id,
        condominioId: row.condominioId,
        status: (isStatus(row.status) ? row.status : "rascunho") as StatusDoc,
        enviadoEm: row.enviadoEm?.toISOString() ?? null,
        prazoDias: row.prazoDias ?? extrairPrazoDias(modelo, tipo),
        prazoLimite: row.prazoLimite?.toISOString() ?? null,
        meioEnvio: row.meioEnvio ?? "",
        situacaoRecurso: (isSituacaoRecurso(row.situacaoRecurso)
          ? row.situacaoRecurso
          : tipo === "comunicado"
            ? "informativo"
            : "aguardando") as SituacaoRecurso,
        observacaoEnvio: row.observacaoEnvio ?? "",
        dados: normalizarDocumento(sanitizeDoc(row.dados, modeloFabrica(tipo, hoje)), tipo),
      }
    : null;

  // Conversão direta de Notificação vencida → nova Multa limpa (sem fotos antigas).
  const notifOrigem = !inicial ? origemRow[0] : null;
  if (notifOrigem && tipo === "multa") {
    const dNotif = sanitizeDoc(notifOrigem.dados, modeloFabrica("notificacao", hoje));
    const condo = condosOpts.find((c) => c.id === notifOrigem.condominioId);
    const tipoEntidade: TipoEntidade =
      condo?.tipoEntidade ?? dNotif.tipoEntidade ?? inferirTipoEntidade(notifOrigem.condominioNome);
    const destPadrao = destinatarioPorEntidade(tipoEntidade);
    const destOrig = destinatarioDe(dNotif);
    const dest =
      destOrig && !/^\[[^\]]+\]$/.test(destOrig) && !/^(cond[oô]mino|associado)$/i.test(destOrig)
        ? destOrig
        : destPadrao;
    const emailOrig = emailDestinatarioDe(dNotif);
    const emailDest = emailOrig && !/^\[[^\]]+\]$/.test(emailOrig) ? emailOrig : "";
    const unid = unidadeDe(dNotif);
    const assuntoNotif = notifOrigem.assunto || assuntoDe(dNotif);
    const dataNotif = dataCurta(notifOrigem.enviadoEm ?? notifOrigem.criadoEm);
    const dataOcorr = campoValor(dNotif, /data da ocorr/i);
    const rascunhoMulta = normalizarDocumento(
      {
        ...modelo,
        numero: "",
        data: hoje,
        condominio: condo?.nome ?? notifOrigem.condominioNome,
        tipoEntidade,
        local: condo?.cidade || dNotif.local || modelo.local,
        imagens: [],
        galeria: { titulo: "", posicao: "fim" },
        saudacao: tipoEntidade === "associacao" ? "Prezado(a) associado(a)," : "Prezado(a) condômino(a),",
        campos: modelo.campos.map((c) => {
          if (/^destinat/i.test(c.label)) return { ...c, value: dest };
          if (/^unidade/i.test(c.label) && unid) return { ...c, value: unid };
          if (/^e?mail(dodestinatario)?$/.test(normalizarTexto(c.label)) && emailDest) {
            return { ...c, value: emailDest };
          }
          if (/notifica[çc][ãa]o anterior/i.test(c.label)) {
            return { ...c, value: `${notifOrigem.numero} de ${dataNotif}` };
          }
          if (/data da infra/i.test(c.label) && dataOcorr) return { ...c, value: dataOcorr };
          if (/infra[çc][ãa]o/i.test(c.label) && assuntoNotif) return { ...c, value: assuntoNotif };
          return c;
        }),
      },
      "multa",
    );
    inicial = {
      id: "",
      condominioId: notifOrigem.condominioId,
      status: "rascunho",
      enviadoEm: null,
      prazoDias: 10,
      prazoLimite: null,
      meioEnvio: "",
      situacaoRecurso: "aguardando",
      observacaoEnvio: `Originada da notificação ${notifOrigem.numero} (enviada em ${dataNotif}).`,
      dados: rascunhoMulta,
    };
  }

  const itens: SalvoItem[] = salvos.map((s) => {
    const d = normalizarDocumento(sanitizeDoc(s.dados, modeloFabrica(tipo, hoje)), tipo);
    return {
      id: s.id,
      numero: s.numero,
      condominioId: s.condominioId,
      condominioNome: s.condominioNome,
      assunto: assuntoDe(d),
      unidade: unidadeDe(d),
      valor: d.destaque.ativo ? d.destaque.value : "",
      status: isStatus(s.status) ? s.status : "rascunho",
      enviadoEm: s.enviadoEm?.toISOString() ?? null,
      prazoDias: s.prazoDias ?? null,
      prazoLimite: s.prazoLimite?.toISOString() ?? null,
      meioEnvio: s.meioEnvio ?? null,
      situacaoRecurso: isSituacaoRecurso(s.situacaoRecurso)
        ? s.situacaoRecurso
        : tipo === "comunicado"
          ? "informativo"
          : "aguardando",
      observacaoEnvio: s.observacaoEnvio ?? null,
      alertaEnviadoEm: s.alertaEnviadoEm?.toISOString() ?? null,
      criadoEm: s.criadoEm.toISOString(),
      atualizadoEm: s.atualizadoEm.toISOString(),
    };
  });

  return (
    <>
      <Hero
        compact
        eyebrow={seg.eyebrow}
        titulo={seg.heroTitulo}
        texto={seg.heroTexto}
        bullets={[
          "Todos os campos editáveis",
          "Controle de envio e prazos",
          "PDF A4 no padrão Gerencial",
        ]}
        aside={
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-brand/30 bg-white/[0.07] p-3 backdrop-blur-sm">
            <div className="rounded-lg bg-white/10 px-2.5 py-2">
              <p className="text-[8.5px] font-bold uppercase tracking-[0.1em] text-white/50">
                {seg.plural} salvas
              </p>
              <p className="text-[18px] font-extrabold">{salvos.length}</p>
            </div>
            <div className="rounded-lg bg-white/10 px-2.5 py-2">
              <p className="text-[8.5px] font-bold uppercase tracking-[0.1em] text-white/50">
                Documentos do condomínio
              </p>
              <p className="text-[18px] font-extrabold">{totalDocs}</p>
            </div>
            <div className="rounded-lg bg-white/10 px-2.5 py-2">
              <p className="text-[8.5px] font-bold uppercase tracking-[0.1em] text-white/50">IA</p>
              <p className={`text-[18px] font-extrabold ${ia.apiKey ? "text-brand" : "text-white/70"}`}>
                {ia.apiKey ? "Ativa" : "Pendente"}
              </p>
            </div>
          </div>
        }
      />
      <SegmentWorkspace
        key={origemParam ? `origem-${origemParam}` : novoParam ? "rascunho-limpo" : (inicial?.id || "novo")}
        tipo={tipo}
        condominios={condosOpts}
        modelo={modelo}
        modeloPersonalizado={!!modeloRow[0]}
        hoje={hoje}
        salvos={itens}
        inicial={inicial}
      />
    </>
  );
}
