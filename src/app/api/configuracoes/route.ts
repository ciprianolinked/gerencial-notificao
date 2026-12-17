import { NextResponse } from "next/server";
import { erro, erroDeExcecao } from "@/lib/api";
import { gravarConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

const s = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : null);

export async function PUT(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return erro("Envio inválido.");

    // IA Gemini
    if (typeof body.apiKey === "string") {
      const chave = body.apiKey.trim();
      if (chave) await gravarConfig("gemini_api_key", chave.slice(0, 300));
    }
    if (body.removerChave === true) await gravarConfig("gemini_api_key", null);

    if (typeof body.model === "string") {
      const modelo = body.model.trim().slice(0, 100);
      await gravarConfig("gemini_model", modelo || null);
    }

    // E-mail de alertas de prazo
    if (typeof body.emailDestino === "string") {
      await gravarConfig("email_destino", s(body.emailDestino, 200) || null);
    }
    if (typeof body.emailSupervisora === "string") {
      await gravarConfig("email_supervisora", s(body.emailSupervisora, 160) || null);
    }
    if (body.emailProvedor === "smtp" || body.emailProvedor === "resend") {
      await gravarConfig("email_provedor", body.emailProvedor);
    }
    if (typeof body.emailRemetente === "string") {
      await gravarConfig("email_remetente", s(body.emailRemetente, 200) || null);
    }
    if (typeof body.resendApiKey === "string" && body.resendApiKey.trim()) {
      await gravarConfig("resend_api_key", body.resendApiKey.trim().slice(0, 300));
    }
    if (typeof body.smtpHost === "string") {
      await gravarConfig("smtp_host", s(body.smtpHost, 200) || null);
    }
    if (typeof body.smtpPort === "string" || typeof body.smtpPort === "number") {
      const p = String(body.smtpPort).trim();
      await gravarConfig("smtp_port", p && Number.isFinite(Number(p)) ? p : null);
    }
    if (typeof body.smtpUser === "string") {
      await gravarConfig("smtp_user", s(body.smtpUser, 200) || null);
    }
    if (typeof body.smtpPass === "string" && body.smtpPass.trim()) {
      await gravarConfig("smtp_pass", body.smtpPass.trim().slice(0, 300));
    }
    if (typeof body.smtpSecure === "boolean") {
      await gravarConfig("smtp_secure", body.smtpSecure ? "true" : "false");
    }
    if (body.removerSegredosEmail === true) {
      await Promise.all([
        gravarConfig("resend_api_key", null),
        gravarConfig("smtp_pass", null),
      ]);
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return erroDeExcecao(e);
  }
}
