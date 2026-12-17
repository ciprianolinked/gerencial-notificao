"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon, Spinner } from "./Icon";

export function EmailConfigForm({
  destinoInicial,
  supervisoraInicial,
  provedorInicial,
  remetenteInicial,
  smtpHostInicial,
  smtpPortInicial,
  smtpUserInicial,
  smtpSecureInicial,
  temResendKey,
  temSmtpPass,
}: {
  destinoInicial: string;
  supervisoraInicial: string;
  provedorInicial: "smtp" | "resend";
  remetenteInicial: string;
  smtpHostInicial: string;
  smtpPortInicial: number;
  smtpUserInicial: string;
  smtpSecureInicial: boolean;
  temResendKey: boolean;
  temSmtpPass: boolean;
}) {
  const router = useRouter();
  const [destino, setDestino] = useState(destinoInicial);
  const [supervisora, setSupervisora] = useState(supervisoraInicial);
  const [provedor, setProvedor] = useState<"smtp" | "resend">(provedorInicial);
  const [remetente, setRemetente] = useState(remetenteInicial);
  const [resendApiKey, setResendApiKey] = useState("");
  const [smtpHost, setSmtpHost] = useState(smtpHostInicial);
  const [smtpPort, setSmtpPort] = useState(String(smtpPortInicial));
  const [smtpUser, setSmtpUser] = useState(smtpUserInicial);
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpSecure, setSmtpSecure] = useState(smtpSecureInicial);

  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  async function salvar(extra?: { removerSegredosEmail?: boolean }) {
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/configuracoes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emailDestino: destino,
          emailSupervisora: supervisora,
          emailProvedor: provedor,
          emailRemetente: remetente,
          resendApiKey,
          smtpHost,
          smtpPort: Number(smtpPort) || 587,
          smtpUser,
          smtpPass,
          smtpSecure,
          ...extra,
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg({ ok: false, texto: j.erro ?? "Não foi possível salvar." });
        return false;
      }
      setResendApiKey("");
      setSmtpPass("");
      setMsg({ ok: true, texto: "Configuração de alertas por e-mail salva." });
      router.refresh();
      return true;
    } catch {
      setMsg({ ok: false, texto: "Falha de conexão ao salvar." });
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function testar() {
    const ok = await salvar();
    if (!ok) return;
    setTestando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/email/testar", { method: "POST" });
      const j = await r.json();
      setMsg(
        r.ok
          ? { ok: true, texto: `E-mail de teste enviado para ${j.para} via ${j.via.toUpperCase()}.` }
          : { ok: false, texto: j.erro ?? "Falha no envio de teste." },
      );
    } catch {
      setMsg({ ok: false, texto: "Falha de conexão ao testar envio de e-mail." });
    } finally {
      setTestando(false);
    }
  }

  return (
    <div className="grid gap-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="em-supervisora">
            Supervisora responsável
          </label>
          <input
            id="em-supervisora"
            className="field"
            value={supervisora}
            onChange={(e) => setSupervisora(e.target.value)}
            placeholder="Stephany Bridge"
          />
        </div>
        <div>
          <label className="label" htmlFor="em-destino">
            E-mail que recebe os alertas *
          </label>
          <input
            id="em-destino"
            type="email"
            className="field font-mono"
            value={destino}
            onChange={(e) => setDestino(e.target.value)}
            placeholder="contato@gerencialcond.com.br"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="em-provedor">
            Provedor de envio
          </label>
          <select
            id="em-provedor"
            className="field"
            value={provedor}
            onChange={(e) => setProvedor(e.target.value === "resend" ? "resend" : "smtp")}
          >
            <option value="smtp">SMTP (e-mail corporativo / Gmail / Microsoft 365)</option>
            <option value="resend">Resend (API gratuita até 3.000 e-mails/mês)</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="em-remetente">
            Remetente (From)
          </label>
          <input
            id="em-remetente"
            className="field font-mono"
            value={remetente}
            onChange={(e) => setRemetente(e.target.value)}
            placeholder="Gerencial <contato@gerencialcond.com.br>"
          />
        </div>
      </div>

      {provedor === "resend" ? (
        <div>
          <label className="label" htmlFor="em-resend">
            Chave de API da Resend (RESEND_API_KEY)
          </label>
          <input
            id="em-resend"
            type="password"
            autoComplete="off"
            className="field font-mono"
            value={resendApiKey}
            onChange={(e) => setResendApiKey(e.target.value)}
            placeholder={temResendKey ? "Chave salva — deixe em branco para manter" : "re_..."}
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Crie uma chave gratuita em <span className="font-mono">resend.com</span> ou defina{" "}
            <span className="font-mono">RESEND_API_KEY</span> no Vercel.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-6">
          <div className="sm:col-span-4">
            <label className="label" htmlFor="em-host">
              Servidor SMTP (Host)
            </label>
            <input
              id="em-host"
              className="field font-mono"
              value={smtpHost}
              onChange={(e) => setSmtpHost(e.target.value)}
              placeholder="smtp.gerencialcond.com.br ou smtp.gmail.com"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="em-port">
              Porta
            </label>
            <input
              id="em-port"
              type="number"
              className="field font-mono"
              value={smtpPort}
              onChange={(e) => {
                setSmtpPort(e.target.value);
                if (e.target.value === "465") setSmtpSecure(true);
                if (e.target.value === "587") setSmtpSecure(false);
              }}
              placeholder="587"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="label" htmlFor="em-user">
              Usuário / E-mail SMTP
            </label>
            <input
              id="em-user"
              className="field font-mono"
              value={smtpUser}
              onChange={(e) => setSmtpUser(e.target.value)}
              placeholder="contato@gerencialcond.com.br"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="label" htmlFor="em-pass">
              Senha / Senha de aplicativo SMTP
            </label>
            <input
              id="em-pass"
              type="password"
              autoComplete="off"
              className="field font-mono"
              value={smtpPass}
              onChange={(e) => setSmtpPass(e.target.value)}
              placeholder={temSmtpPass ? "Senha salva — deixe em branco para manter" : "••••••••"}
            />
          </div>
          <label className="flex items-center gap-2 text-[12px] text-slate-600 sm:col-span-6">
            <input
              type="checkbox"
              className="accent-[#181447]"
              checked={smtpSecure}
              onChange={(e) => setSmtpSecure(e.target.checked)}
            />
            Usar SSL/TLS direto (marque para porta 465; desmarque para STARTTLS na porta 587)
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => salvar()}
          disabled={salvando || testando}
        >
          {salvando ? <Spinner /> : <Icon name="save" />} Salvar e-mail
        </button>
        <button
          type="button"
          className="btn btn-brand"
          onClick={testar}
          disabled={salvando || testando}
        >
          {testando ? <Spinner /> : <Icon name="bell" />} Enviar e-mail de teste
        </button>
        {temResendKey || temSmtpPass ? (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() =>
              window.confirm("Remover as credenciais de e-mail salvas?") &&
              salvar({ removerSegredosEmail: true })
            }
            disabled={salvando || testando}
          >
            <Icon name="trash" className="h-3.5 w-3.5" /> Limpar credenciais
          </button>
        ) : null}
      </div>

      {msg ? (
        <p
          role="status"
          className={`rounded-lg px-3 py-2 text-[12.5px] font-semibold ${
            msg.ok ? "bg-success-soft text-success" : "bg-red-50 text-red-700"
          }`}
        >
          {msg.texto}
        </p>
      ) : null}
    </div>
  );
}
