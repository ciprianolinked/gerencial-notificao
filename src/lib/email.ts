import nodemailer from "nodemailer";
import { lerConfig } from "./config";
import { dataCurta } from "./format";
import { avaliarPrazo } from "./prazos";
import type { SituacaoRecurso, StatusDoc, TipoDoc } from "./types";

export const EMAIL_CONTROLE_PADRAO = "contato@gerencialcond.com.br";
export const NOME_SUPERVISORA_PADRAO = "Stephany Bridge";

export class EmailConfigError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type EmailConfig = {
  destino: string;
  supervisora: string;
  provedor: "smtp" | "resend";
  remetente: string;
  resendApiKey: string | null;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string | null;
  smtpSecure: boolean;
  configurado: boolean;
  origem: "banco" | "ambiente" | null;
};

export async function getEmailConfig(): Promise<EmailConfig> {
  const [
    destinoDb,
    supervisoraDb,
    provedorDb,
    remetenteDb,
    resendDb,
    hostDb,
    portDb,
    userDb,
    passDb,
    secureDb,
  ] = await Promise.all([
    lerConfig("email_destino"),
    lerConfig("email_supervisora"),
    lerConfig("email_provedor"),
    lerConfig("email_remetente"),
    lerConfig("resend_api_key"),
    lerConfig("smtp_host"),
    lerConfig("smtp_port"),
    lerConfig("smtp_user"),
    lerConfig("smtp_pass"),
    lerConfig("smtp_secure"),
  ]);

  const destino = destinoDb || process.env.ALERTA_EMAIL_PARA || EMAIL_CONTROLE_PADRAO;
  const supervisora = supervisoraDb || process.env.ALERTA_SUPERVISORA || NOME_SUPERVISORA_PADRAO;
  const resendApiKey = resendDb || process.env.RESEND_API_KEY || null;
  const smtpHost = hostDb || process.env.SMTP_HOST || "";
  const smtpPort = Number(portDb || process.env.SMTP_PORT || 587) || 587;
  const smtpUser = userDb || process.env.SMTP_USER || "";
  const smtpPass = passDb || process.env.SMTP_PASS || null;
  const smtpSecure =
    secureDb !== null
      ? secureDb === "true"
      : process.env.SMTP_SECURE !== undefined
        ? process.env.SMTP_SECURE === "true"
        : smtpPort === 465;

  const provedor: "smtp" | "resend" =
    provedorDb === "resend" || provedorDb === "smtp"
      ? provedorDb
      : resendApiKey
        ? "resend"
        : "smtp";

  const remetente =
    remetenteDb ||
    process.env.EMAIL_FROM ||
    (smtpUser ? `Gerencial Governança <${smtpUser}>` : "Gerencial Governança <onboarding@resend.dev>");

  const smtpOk = !!(smtpHost && smtpUser && smtpPass);
  const resendOk = !!resendApiKey;
  const configurado = provedor === "resend" ? resendOk || smtpOk : smtpOk || resendOk;
  const origem: "banco" | "ambiente" | null =
    resendDb || passDb || hostDb
      ? "banco"
      : process.env.RESEND_API_KEY || process.env.SMTP_HOST
        ? "ambiente"
        : null;

  return {
    destino,
    supervisora,
    provedor,
    remetente,
    resendApiKey,
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    smtpSecure,
    configurado,
    origem,
  };
}

export async function enviarEmail(opts: {
  para: string;
  assunto: string;
  html: string;
  texto: string;
}): Promise<{ via: "resend" | "smtp"; id?: string }> {
  const cfg = await getEmailConfig();
  if (!cfg.configurado) {
    throw new EmailConfigError(
      "O envio automático de e-mail ainda não foi configurado. Informe os dados SMTP ou a chave Resend em Configurar IA e Alertas.",
      400,
    );
  }

  const usarResend =
    (cfg.provedor === "resend" && !!cfg.resendApiKey) ||
    (!cfg.smtpHost && !!cfg.resendApiKey);

  if (usarResend && cfg.resendApiKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: cfg.remetente,
        to: [opts.para],
        subject: opts.assunto,
        html: opts.html,
        text: opts.texto,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const j = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      throw new EmailConfigError(
        `Falha ao enviar via Resend (${res.status}): ${j.message ?? "verifique a chave e o remetente."}`,
        502,
      );
    }
    return { via: "resend", id: j.id };
  }

  const transport = nodemailer.createTransport({
    host: cfg.smtpHost,
    port: cfg.smtpPort,
    secure: cfg.smtpSecure,
    auth: { user: cfg.smtpUser, pass: cfg.smtpPass ?? "" },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 20_000,
  });

  const info = await transport.sendMail({
    from: cfg.remetente,
    to: opts.para,
    subject: opts.assunto,
    text: opts.texto,
    html: opts.html,
  });
  return { via: "smtp", id: info.messageId };
}

export type ItemVencidoEmail = {
  id: string;
  tipo: TipoDoc;
  numero: string;
  condominioNome: string;
  unidade: string;
  assunto: string;
  valor: string;
  status: StatusDoc;
  enviadoEm: Date | null;
  prazoLimite: Date | null;
  situacaoRecurso: SituacaoRecurso;
};

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Monta o relatório em HTML e texto puro direcionado à Stephany Bridge. */
export function montarRelatorioVencidos(
  itens: ItemVencidoEmail[],
  supervisora: string,
  baseUrl: string,
): { assunto: string; html: string; texto: string } {
  const notificacoes = itens.filter((i) => i.tipo === "notificacao");
  const multas = itens.filter((i) => i.tipo === "multa");
  const hoje = dataCurta(new Date());

  const assunto = `[Gerencial] ${itens.length} documento(s) com prazo de recurso vencido — ${hoje}`;

  const linhasTexto = (lista: ItemVencidoEmail[], titulo: string) => {
    if (lista.length === 0) return "";
    return [
      `\n${titulo.toUpperCase()} (${lista.length})`,
      ...lista.map((i) => {
        const av = avaliarPrazo(i);
        const link = `${baseUrl}/${i.tipo}?id=${i.id}`;
        const linkMulta = i.tipo === "notificacao" ? ` | Aplicar multa: ${baseUrl}/multa?novo=1&origem=${i.id}` : "";
        return `- ${i.numero} | ${i.condominioNome || "Sem condomínio"} | Unidade: ${i.unidade || "—"} | Assunto: ${i.assunto}${i.valor ? ` | Valor: ${i.valor}` : ""} | Enviado em: ${dataCurta(i.enviadoEm)} | Prazo limite: ${dataCurta(i.prazoLimite)} (${av.rotulo})\n  Abrir: ${link}${linkMulta}`;
      }),
    ].join("\n");
  };

  const texto = [
    `Olá, ${supervisora}!`,
    "",
    `Segue o relatório atualizado em ${hoje} com as notificações e multas da Gerencial que ultrapassaram o prazo de defesa/recurso e aguardam providência:`,
    linhasTexto(notificacoes, "Notificações com prazo vencido (prontas para avaliar aplicação de multa)"),
    linhasTexto(multas, "Multas com prazo de recurso vencido (prontas para cobrança definitiva)"),
    "",
    `Painel completo de controle: ${baseUrl}/controle`,
    "",
    "Gerencial Governança ADM & Gestão Condominial",
  ]
    .filter((x) => x !== undefined)
    .join("\n");

  const blocoHtml = (lista: ItemVencidoEmail[], titulo: string, subtitulo: string) => {
    if (lista.length === 0) return "";
    const rows = lista
      .map((i) => {
        const av = avaliarPrazo(i);
        const link = `${baseUrl}/${i.tipo}?id=${i.id}`;
        const btnMulta =
          i.tipo === "notificacao"
            ? `<a href="${baseUrl}/multa?novo=1&origem=${i.id}" style="display:inline-block;margin-left:6px;padding:4px 8px;border-radius:6px;background:#fab12a;color:#100e30;font-weight:700;text-decoration:none;font-size:11px;">Aplicar multa</a>`
            : "";
        return `<tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e3e0d3;font-family:monospace;font-weight:700;color:#181447;white-space:nowrap;">${esc(i.numero)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e3e0d3;">
            <strong style="color:#181447;">${esc(i.condominioNome || "Sem condomínio")}</strong><br/>
            <span style="color:#6b6b7d;font-size:11px;">${esc(i.unidade || "Unidade não informada")} · ${esc(i.assunto)}</span>
            ${i.valor ? `<br/><span style="color:#8a5c00;font-weight:700;font-size:11px;">${esc(i.valor)}</span>` : ""}
          </td>
          <td style="padding:8px 10px;border-bottom:1px solid #e3e0d3;white-space:nowrap;font-size:12px;">${esc(dataCurta(i.enviadoEm))}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e3e0d3;white-space:nowrap;font-size:12px;">
            <strong style="color:#bf000f;">${esc(dataCurta(i.prazoLimite))}</strong><br/>
            <span style="color:#bf000f;font-size:11px;">${esc(av.rotulo)}</span>
          </td>
          <td style="padding:8px 10px;border-bottom:1px solid #e3e0d3;text-align:right;white-space:nowrap;">
            <a href="${link}" style="display:inline-block;padding:4px 8px;border-radius:6px;border:1px solid #e3e0d3;color:#181447;font-weight:700;text-decoration:none;font-size:11px;">Abrir</a>${btnMulta}
          </td>
        </tr>`;
      })
      .join("");
    return `<div style="margin-top:20px;">
      <h2 style="margin:0;font-size:15px;color:#181447;">${esc(titulo)} (${lista.length})</h2>
      <p style="margin:4px 0 10px;font-size:12px;color:#6b6b7d;">${esc(subtitulo)}</p>
      <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #e3e0d3;background:#fff;">
        <thead>
          <tr style="background:#f6f4ee;text-align:left;font-size:10px;text-transform:uppercase;color:#6b6b7d;">
            <th style="padding:8px 10px;border-bottom:1px solid #e3e0d3;">Protocolo</th>
            <th style="padding:8px 10px;border-bottom:1px solid #e3e0d3;">Condomínio / Unidade / Assunto</th>
            <th style="padding:8px 10px;border-bottom:1px solid #e3e0d3;">Enviado em</th>
            <th style="padding:8px 10px;border-bottom:1px solid #e3e0d3;">Prazo limite</th>
            <th style="padding:8px 10px;border-bottom:1px solid #e3e0d3;"></th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  };

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:24px;background:#f6f4ee;font-family:Arial,Helvetica,sans-serif;color:#23233a;">
  <div style="max-width:760px;margin:0 auto;background:#ffffff;border:1px solid #e3e0d3;border-radius:14px;overflow:hidden;">
    <div style="background:#181447;color:#ffffff;padding:22px 26px;border-bottom:3px solid #fab12a;">
      <p style="margin:0;font-size:10px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#fab12a;">Gerencial · Controle de Prazos</p>
      <h1 style="margin:6px 0 0;font-size:20px;line-height:1.25;">Notificações e multas com prazo de recurso vencido</h1>
    </div>
    <div style="padding:22px 26px;">
      <p style="margin:0 0 10px;font-size:13.5px;">Olá, <strong>${esc(supervisora)}</strong>,</p>
      <p style="margin:0;font-size:13px;line-height:1.5;color:#45556c;">
        Em <strong>${esc(hoje)}</strong>, constam <strong>${itens.length} documento(s)</strong> (${notificacoes.length} notificação(ões) e ${multas.length} multa(s)) cujo prazo para defesa ou recurso já foi encerrado e permanecem aguardando providência.
      </p>
      ${blocoHtml(
        notificacoes,
        "Notificações com prazo vencido",
        "Prazo de defesa/regularização encerrado — prontas para avaliar aplicação de multa.",
      )}
      ${blocoHtml(
        multas,
        "Multas com prazo de recurso vencido",
        "Prazo de recurso encerrado — prontas para confirmação de cobrança.",
      )}
      <div style="margin-top:22px;">
        <a href="${baseUrl}/controle" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#181447;color:#ffffff;font-weight:700;text-decoration:none;font-size:13px;">Abrir Controle Completo de Envios</a>
      </div>
    </div>
    <div style="padding:14px 26px;background:#f6f4ee;border-top:1px solid #e3e0d3;font-size:11px;color:#6b6b7d;">
      Gerencial Governança ADM &amp; Gestão Condominial — alerta automático de governança condominial.
    </div>
  </div>
</body>
</html>`;

  return { assunto, html, texto };
}
