import { NextResponse } from "next/server";
import { erroDeExcecao } from "@/lib/api";
import { enviarEmail, getEmailConfig } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const cfg = await getEmailConfig();
    const origem = new URL(req.url).origin;
    const html = `<!DOCTYPE html>
<html lang="pt-BR"><body style="font-family:Arial,Helvetica,sans-serif;background:#f6f4ee;padding:24px;color:#23233a;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e3e0d3;border-radius:12px;overflow:hidden;">
    <div style="background:#181447;color:#fff;padding:18px 22px;border-bottom:3px solid #fab12a;">
      <p style="margin:0;font-size:10px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#fab12a;">Gerencial · Teste de alerta</p>
      <h1 style="margin:4px 0 0;font-size:18px;">Envio de e-mail configurado com sucesso</h1>
    </div>
    <div style="padding:18px 22px;font-size:13px;line-height:1.5;">
      <p style="margin:0 0 10px;">Olá, <strong>${cfg.supervisora}</strong>,</p>
      <p style="margin:0 0 12px;">Este e-mail confirma que os alertas automáticos de <strong>notificações e multas com prazo de recurso vencido</strong> estão funcionando para <strong>${cfg.destino}</strong>.</p>
      <a href="${origem}/controle" style="display:inline-block;padding:9px 14px;border-radius:8px;background:#fab12a;color:#100e30;font-weight:700;text-decoration:none;font-size:12.5px;">Abrir Controle de Envios</a>
    </div>
  </div>
</body></html>`;
    const texto = `Olá, ${cfg.supervisora}!\n\nEste e-mail confirma que os alertas de prazos vencidos da Gerencial estão configurados para ${cfg.destino}.\nAcesse: ${origem}/controle`;

    const res = await enviarEmail({
      para: cfg.destino,
      assunto: "[Gerencial] Teste de alerta de prazos — configuração confirmada",
      html,
      texto,
    });
    return NextResponse.json({ ok: true, para: cfg.destino, via: res.via });
  } catch (e) {
    return erroDeExcecao(e);
  }
}
