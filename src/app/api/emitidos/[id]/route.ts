import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { documentosEmitidos } from "@/db/schema";
import { ehUuid, erro, erroDeExcecao, texto } from "@/lib/api";
import { assuntoDe, proximoNumero } from "@/lib/emitidos";
import { modeloFabrica } from "@/lib/modelos";
import { normalizarDocumento } from "@/lib/padrao-documento";
import { calcularPrazoLimite, extrairPrazoDias, parseDataInput } from "@/lib/prazos";
import { isSituacaoRecurso, isStatus, isTipo, sanitizeDoc } from "@/lib/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

function lerPrazoDias(v: unknown): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(365, Math.round(n)));
}

export async function PUT(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    if (!ehUuid(id)) return erro("Documento não encontrado.", 404);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || !isTipo(body.tipo)) return erro("Tipo de documento inválido.");
    const tipo = body.tipo;

    const [atual] = await db
      .select()
      .from(documentosEmitidos)
      .where(eq(documentosEmitidos.id, id))
      .limit(1);
    if (!atual) return erro("Documento não encontrado.", 404);

    const status = isStatus(body.status) ? body.status : (isStatus(atual.status) ? atual.status : "rascunho");
    const dados = normalizarDocumento(sanitizeDoc(body.dados, modeloFabrica(tipo, "")), tipo);
    if (!dados.numero.trim()) dados.numero = await proximoNumero(tipo);

    const condominioId =
      typeof body.condominioId === "string" && ehUuid(body.condominioId)
        ? body.condominioId
        : null;

    let enviadoEm: Date | null = atual.enviadoEm;
    if ("enviadoEm" in body) {
      enviadoEm = typeof body.enviadoEm === "string" ? parseDataInput(body.enviadoEm) : null;
    }
    if (status === "enviado" && !enviadoEm) enviadoEm = new Date();
    if (status !== "enviado" && !("enviadoEm" in body)) enviadoEm = null;

    const prazoRecebido = lerPrazoDias(body.prazoDias);
    const prazoDias =
      tipo === "comunicado"
        ? null
        : prazoRecebido !== undefined
          ? prazoRecebido
          : atual.prazoDias ?? extrairPrazoDias(dados, tipo);

    let prazoLimite: Date | null = atual.prazoLimite;
    if (tipo === "comunicado") {
      prazoLimite = null;
    } else if ("prazoLimite" in body) {
      prazoLimite = typeof body.prazoLimite === "string" ? parseDataInput(body.prazoLimite) : null;
      if (!prazoLimite && enviadoEm && prazoDias !== null) {
        prazoLimite = calcularPrazoLimite(enviadoEm, prazoDias);
      }
    } else if (enviadoEm && prazoDias !== null) {
      prazoLimite = calcularPrazoLimite(enviadoEm, prazoDias);
    } else if (!enviadoEm) {
      prazoLimite = null;
    }

    const situacaoRecurso = isSituacaoRecurso(body.situacaoRecurso)
      ? body.situacaoRecurso
      : tipo === "comunicado"
        ? "informativo"
        : isSituacaoRecurso(atual.situacaoRecurso)
          ? atual.situacaoRecurso
          : "aguardando";

    const meioEnvio = "meioEnvio" in body ? texto(body.meioEnvio, 80) : atual.meioEnvio;
    const observacaoEnvio =
      "observacaoEnvio" in body ? texto(body.observacaoEnvio, 1000) : atual.observacaoEnvio;

    const [r] = await db
      .update(documentosEmitidos)
      .set({
        numero: dados.numero,
        condominioId,
        condominioNome: dados.condominio,
        assunto: assuntoDe(dados),
        status,
        enviadoEm,
        prazoDias,
        prazoLimite,
        meioEnvio,
        situacaoRecurso,
        observacaoEnvio,
        dados,
        atualizadoEm: new Date(),
      })
      .where(eq(documentosEmitidos.id, id))
      .returning({
        id: documentosEmitidos.id,
        numero: documentosEmitidos.numero,
        status: documentosEmitidos.status,
        enviadoEm: documentosEmitidos.enviadoEm,
        prazoDias: documentosEmitidos.prazoDias,
        prazoLimite: documentosEmitidos.prazoLimite,
        meioEnvio: documentosEmitidos.meioEnvio,
        situacaoRecurso: documentosEmitidos.situacaoRecurso,
        observacaoEnvio: documentosEmitidos.observacaoEnvio,
      });
    if (!r) return erro("Documento não encontrado.", 404);
    return NextResponse.json(r);
  } catch (e) {
    return erroDeExcecao(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    if (!ehUuid(id)) return erro("Documento não encontrado.", 404);
    await db.delete(documentosEmitidos).where(eq(documentosEmitidos.id, id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return erroDeExcecao(e);
  }
}

/** Atualização rápida do controle de envio, datas, prazos e situação do recurso. */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    if (!ehUuid(id)) return erro("Documento não encontrado.", 404);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return erro("Envio inválido.");

    const [atual] = await db
      .select()
      .from(documentosEmitidos)
      .where(eq(documentosEmitidos.id, id))
      .limit(1);
    if (!atual) return erro("Documento não encontrado.", 404);

    const tipo = isTipo(atual.tipo) ? atual.tipo : "notificacao";
    const status =
      "status" in body
        ? isStatus(body.status)
          ? body.status
          : null
        : isStatus(atual.status)
          ? atual.status
          : "rascunho";
    if (!status) return erro("Status inválido.");

    let enviadoEm: Date | null = atual.enviadoEm;
    if ("enviadoEm" in body) {
      enviadoEm = typeof body.enviadoEm === "string" ? parseDataInput(body.enviadoEm) : null;
    } else if (status === "enviado" && !enviadoEm) {
      enviadoEm = new Date();
    } else if (status !== "enviado" && "status" in body) {
      enviadoEm = null;
    }

    const dadosDoc = sanitizeDoc(atual.dados, modeloFabrica(tipo, ""));
    const prazoRecebido = lerPrazoDias(body.prazoDias);
    const prazoDias =
      tipo === "comunicado"
        ? null
        : prazoRecebido !== undefined
          ? prazoRecebido
          : atual.prazoDias ?? extrairPrazoDias(dadosDoc, tipo);

    let prazoLimite: Date | null = atual.prazoLimite;
    if (tipo === "comunicado") {
      prazoLimite = null;
    } else if ("prazoLimite" in body) {
      prazoLimite = typeof body.prazoLimite === "string" ? parseDataInput(body.prazoLimite) : null;
      if (!prazoLimite && enviadoEm && prazoDias !== null) {
        prazoLimite = calcularPrazoLimite(enviadoEm, prazoDias);
      }
    } else if ("enviadoEm" in body || "prazoDias" in body || (status === "enviado" && !prazoLimite)) {
      prazoLimite =
        enviadoEm && prazoDias !== null ? calcularPrazoLimite(enviadoEm, prazoDias) : null;
    } else if (status !== "enviado" && "status" in body) {
      prazoLimite = null;
    }

    const situacaoRecurso =
      "situacaoRecurso" in body
        ? isSituacaoRecurso(body.situacaoRecurso)
          ? body.situacaoRecurso
          : atual.situacaoRecurso
        : atual.situacaoRecurso;

    const meioEnvio = "meioEnvio" in body ? texto(body.meioEnvio, 80) : atual.meioEnvio;
    const observacaoEnvio =
      "observacaoEnvio" in body ? texto(body.observacaoEnvio, 1000) : atual.observacaoEnvio;

    // Se o prazo foi estendido ou alterado, permite novo alerta automático se vencer de novo.
    const limparAlerta =
      ("prazoLimite" in body || "enviadoEm" in body || "prazoDias" in body) &&
      prazoLimite?.getTime() !== atual.prazoLimite?.getTime();

    const [r] = await db
      .update(documentosEmitidos)
      .set({
        status,
        enviadoEm,
        prazoDias,
        prazoLimite,
        meioEnvio,
        situacaoRecurso,
        observacaoEnvio,
        ...(limparAlerta ? { alertaEnviadoEm: null } : {}),
        atualizadoEm: new Date(),
      })
      .where(eq(documentosEmitidos.id, id))
      .returning({
        id: documentosEmitidos.id,
        status: documentosEmitidos.status,
        enviadoEm: documentosEmitidos.enviadoEm,
        prazoDias: documentosEmitidos.prazoDias,
        prazoLimite: documentosEmitidos.prazoLimite,
        meioEnvio: documentosEmitidos.meioEnvio,
        situacaoRecurso: documentosEmitidos.situacaoRecurso,
        observacaoEnvio: documentosEmitidos.observacaoEnvio,
        alertaEnviadoEm: documentosEmitidos.alertaEnviadoEm,
      });
    if (!r) return erro("Documento não encontrado.", 404);
    return NextResponse.json(r);
  } catch (e) {
    return erroDeExcecao(e);
  }
}
