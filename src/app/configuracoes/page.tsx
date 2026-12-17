import type { Metadata } from "next";
import { BancoIndisponivel } from "@/components/BancoIndisponivel";
import { EmailConfigForm } from "@/components/EmailConfigForm";
import { Hero } from "@/components/Hero";
import { IaForm } from "@/components/IaForm";
import { verificarBanco } from "@/lib/banco";
import { getIaConfig, mascararChave } from "@/lib/config";
import { getEmailConfig } from "@/lib/email";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Configurar IA e Alertas · Gerencial" };

export default async function ConfiguracoesPage() {
  const banco = await verificarBanco();
  if (!banco.ok) return <BancoIndisponivel status={banco} />;

  const [cfg, emailCfg] = await Promise.all([getIaConfig(), getEmailConfig()]);

  return (
    <>
      <Hero
        compact
        eyebrow="Inteligência artificial · alertas"
        titulo="Configurar a IA e os alertas de prazos."
        texto="A IA do Gemini analisa a documentação dos condomínios para redigir textos, e o envio automático por e-mail avisa quando notificações e multas passam do prazo de recurso."
        bullets={["Troca automática entre 6 modelos Gemini", "Alertas diários de prazo vencido", "Credenciais salvas no servidor"]}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-5">
          <section className="card p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-[18px] text-ink">Conexão com o Gemini</h2>
              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] ${
                  cfg.apiKey ? "bg-success-soft text-success" : "bg-brand-soft text-brand-dark"
                }`}
              >
                {cfg.apiKey ? "Chave configurada" : "Sem chave"}
              </span>
            </div>
            <IaForm chaveMascarada={mascararChave(cfg.apiKey)} origem={cfg.origem} modelo={cfg.model} />
          </section>

          <section id="email" className="card scroll-mt-24 p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-[18px] text-ink">
                  Alertas por e-mail (Prazos vencidos)
                </h2>
                <p className="text-[11.5px] text-slate-500">
                  Envia diariamente às 08h (ou sob demanda em Controle) os prazos vencidos para{" "}
                  <span className="font-mono font-semibold text-ink">{emailCfg.destino}</span>.
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] ${
                  emailCfg.configurado ? "bg-success-soft text-success" : "bg-brand-soft text-brand-dark"
                }`}
              >
                {emailCfg.configurado ? "Ativo" : "Pendente"}
              </span>
            </div>
            <EmailConfigForm
              destinoInicial={emailCfg.destino}
              supervisoraInicial={emailCfg.supervisora}
              provedorInicial={emailCfg.provedor}
              remetenteInicial={emailCfg.remetente}
              smtpHostInicial={emailCfg.smtpHost}
              smtpPortInicial={emailCfg.smtpPort}
              smtpUserInicial={emailCfg.smtpUser}
              smtpSecureInicial={emailCfg.smtpSecure}
              temResendKey={!!emailCfg.resendApiKey}
              temSmtpPass={!!emailCfg.smtpPass}
            />
          </section>
        </div>

        <section className="card p-4 sm:p-5">
          <h2 className="font-display text-[18px] text-ink">Como funciona o controle automático</h2>
          <ol className="mt-3 space-y-3 text-[13px] leading-snug text-slate-600">
            {[
              "Cadastre o condomínio ou associação e envie a documentação (convenção, regimento, atas). O tipo define automaticamente se o destinatário é Condômino ou Associado.",
              "Ao criar e enviar uma notificação ou multa, informe a data de envio e o prazo em dias (ex.: 5 dias para defesa ou 10 dias para recurso).",
              "O sistema calcula a data limite automaticamente e acompanha tudo na aba Controle.",
              "Quando o prazo vence sem defesa registrada, o documento fica em destaque vermelho e é enviado no relatório por e-mail para Stephany Bridge (contato@gerencialcond.com.br).",
              "Com 1 clique em “Aplicar multa”, o sistema já abre uma nova multa limpa com os dados da notificação anterior preenchidos.",
            ].map((t, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-extrabold text-brand">
                  {i + 1}
                </span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
          <p className="mt-4 rounded-lg bg-brand-soft px-3 py-2 text-[12px] leading-snug text-brand-dark">
            A IA é um apoio à redação. Confira sempre fundamentos, valores e prazos antes de emitir
            qualquer documento aos condôminos ou associados.
          </p>
        </section>
      </div>
    </>
  );
}
