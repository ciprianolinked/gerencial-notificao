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

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || !isTipo(body.tipo)) return erro("Tipo de documento inválido.");
    const tipo = body.tipo;

    const dados = normalizarDocumento(sanitizeDoc(body.dados, modeloFabrica(tipo, "")), tipo);
    if (!dados.numero.trim()) dados.numero = await proximoNumero(tipo);

    const status = isStatus(body.status) ? body.status : "rascunho";

    const condominioId =
      typeof body.condominioId === "string" && ehUuid(body.condominioId)
        ? body.condominioId
        : null;

    const enviadoInformado =
      typeof body.enviadoEm === "string" ? parseDataInput(body.enviadoEm) : null;
    const enviadoEm =
      enviadoInformado ?? (status === "enviado" ? new Date() : null);

    const prazoDiasInformado =
      typeof body.prazoDias === "number" && Number.isFinite(body.prazoDias)
        ? Math.max(0, Math.min(365, Math.round(body.prazoDias)))
        : typeof body.prazoDias === "string" && body.prazoDias.trim() !== "" && Number.isFinite(Number(body.prazoDias))
          ? Math.max(0, Math.min(365, Math.round(Number(body.prazoDias))))
          : null;
    const prazoDias =
      tipo === "comunicado"
        ? null
        : prazoDiasInformado ?? extrairPrazoDias(dados, tipo);

    const limiteInformado =
      typeof body.prazoLimite === "string" ? parseDataInput(body.prazoLimite) : null;
    const prazoLimite =
      tipo === "comunicado"
        ? null
        : limiteInformado ??
          (enviadoEm && prazoDias !== null ? calcularPrazoLimite(enviadoEm, prazoDias) : null);

    const situacaoRecurso = isSituacaoRecurso(body.situacaoRecurso)
      ? body.situacaoRecurso
      : tipo === "comunicado"
        ? "informativo"
        : "aguardando";

    const [novo] = await db
      .insert(documentosEmitidos)
      .values({
        tipo,
        numero: dados.numero,
        condominioId,
        condominioNome: dados.condominio,
        assunto: assuntoDe(dados),
        status,
        enviadoEm,
        prazoDias,
        prazoLimite,
        meioEnvio: texto(body.meioEnvio, 80),
        situacaoRecurso,
        observacaoEnvio: texto(body.observacaoEnvio, 1000),
        dados,
      })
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

    return NextResponse.json(novo, { status: 201 });
  } catch (e) {
    return erroDeExcecao(e);
  }
}
