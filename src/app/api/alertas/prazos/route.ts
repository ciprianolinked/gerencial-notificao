import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { documentosEmitidos } from "@/db/schema";
import { erro, erroDeExcecao } from "@/lib/api";
import { enviarEmail, getEmailConfig, montarRelatorioVencidos } from "@/lib/email";
import type { ItemVencidoEmail } from "@/lib/email";
import { modeloFabrica } from "@/lib/modelos";
import { avaliarPrazo } from "@/lib/prazos";
import type { SituacaoRecurso, StatusDoc, TipoDoc } from "@/lib/types";
import { isSituacaoRecurso, isStatus, sanitizeDoc, unidadeDe } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function buscarVencidos(incluirJaAlertados: boolean) {
  const linhas = await db
    .select({
      id: documentosEmitidos.id,
      tipo: documentosEmitidos.tipo,
      numero: documentosEmitidos.numero,
      condominioNome: documentosEmitidos.condominioNome,
      assunto: documentosEmitidos.assunto,
      status: documentosEmitidos.status,
      enviadoEm: documentosEmitidos.enviadoEm,
      prazoLimite: documentosEmitidos.prazoLimite,
      situacaoRecurso: documentosEmitidos.situacaoRecurso,
      alertaEnviadoEm: documentosEmitidos.alertaEnviadoEm,
      dados: documentosEmitidos.dados,
    })
    .from(documentosEmitidos)
    .where(
      and(
        inArray(documentosEmitidos.tipo, ["notificacao", "multa"]),
        eq(documentosEmitidos.status, "enviado"),
        eq(documentosEmitidos.situacaoRecurso, "aguardando"),
        isNotNull(documentosEmitidos.prazoLimite),
      ),
    )
    .orderBy(desc(documentosEmitidos.prazoLimite));

  const vencidos: (ItemVencidoEmail & { alertaEnviadoEm: Date | null })[] = [];
  for (const r of linhas) {
    if (r.tipo !== "notificacao" && r.tipo !== "multa") continue;
    const status: StatusDoc = isStatus(r.status) ? r.status : "enviado";
    const situacaoRecurso: SituacaoRecurso = isSituacaoRecurso(r.situacaoRecurso)
      ? r.situacaoRecurso
      : "aguardando";
    const av = avaliarPrazo({
      tipo: r.tipo as TipoDoc,
      status,
      enviadoEm: r.enviadoEm,
      prazoLimite: r.prazoLimite,
      situacaoRecurso,
    });
    if (av.estado !== "vencido") continue;
    if (!incluirJaAlertados && r.alertaEnviadoEm) continue;

    const d = sanitizeDoc(r.dados, modeloFabrica(r.tipo, ""));
    vencidos.push({
      id: r.id,
      tipo: r.tipo,
      numero: r.numero,
      condominioNome: r.condominioNome,
      unidade: unidadeDe(d),
      assunto: r.assunto,
      valor: d.destaque.ativo ? d.destaque.value : "",
      status,
      enviadoEm: r.enviadoEm,
      prazoLimite: r.prazoLimite,
      situacaoRecurso,
      alertaEnviadoEm: r.alertaEnviadoEm,
    });
  }
  return vencidos;
}

function baseUrlDe(req: Request): string {
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return new URL(req.url).origin;
}

/**
 * Chamado pelo Cron diário do Vercel (ou manualmente com ?dryRun=1 para prévia).
 * Se CRON_SECRET estiver definido no ambiente, exige Bearer token para GET sem dryRun.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const dryRun = url.searchParams.get("dryRun") === "1";
    const cronSecret = process.env.CRON_SECRET?.trim();
    if (!dryRun && cronSecret) {
      const auth = req.headers.get("authorization");
      if (auth !== `Bearer ${cronSecret}`) return erro("Não autorizado.", 401);
    }

    const cfg = await getEmailConfig();
    const vencidos = await buscarVencidos(dryRun);
    if (dryRun) {
      const rel = montarRelatorioVencidos(vencidos, cfg.supervisora, baseUrlDe(req));
      return NextResponse.json({
        destino: cfg.destino,
        supervisora: cfg.supervisora,
        configurado: cfg.configurado,
        totalVencidos: vencidos.length,
        assunto: rel.assunto,
        texto: rel.texto,
      });
    }

    if (vencidos.length === 0) {
      return NextResponse.json({ ok: true, enviados: 0, mensagem: "Nenhum prazo vencido pendente de alerta." });
    }

    const rel = montarRelatorioVencidos(vencidos, cfg.supervisora, baseUrlDe(req));
    const envio = await enviarEmail({
      para: cfg.destino,
      assunto: rel.assunto,
      html: rel.html,
      texto: rel.texto,
    });

    await db
      .update(documentosEmitidos)
      .set({ alertaEnviadoEm: new Date() })
      .where(
        inArray(
          documentosEmitidos.id,
          vencidos.map((v) => v.id),
        ),
      );

    return NextResponse.json({
      ok: true,
      enviados: vencidos.length,
      para: cfg.destino,
      via: envio.via,
    });
  } catch (e) {
    return erroDeExcecao(e);
  }
}

/** Disparo manual pela tela /controle para enviar o relatório à supervisora. */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const incluirJaAlertados = body.incluirJaAlertados !== false;

    const cfg = await getEmailConfig();
    const vencidos = await buscarVencidos(incluirJaAlertados);
    if (vencidos.length === 0) {
      return erro(
        "Não há notificações ou multas com prazo vencido aguardando providência no momento.",
        400,
      );
    }

    const rel = montarRelatorioVencidos(vencidos, cfg.supervisora, baseUrlDe(req));
    const envio = await enviarEmail({
      para: cfg.destino,
      assunto: rel.assunto,
      html: rel.html,
      texto: rel.texto,
    });

    await db
      .update(documentosEmitidos)
      .set({ alertaEnviadoEm: new Date() })
      .where(
        inArray(
          documentosEmitidos.id,
          vencidos.map((v) => v.id),
        ),
      );

    return NextResponse.json({
      ok: true,
      enviados: vencidos.length,
      para: cfg.destino,
      supervisora: cfg.supervisora,
      via: envio.via,
    });
  } catch (e) {
    return erroDeExcecao(e);
  }
}
