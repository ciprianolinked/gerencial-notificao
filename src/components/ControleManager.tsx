"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { dataCurta } from "@/lib/format";
import {
  avaliarPrazo,
  calcularPrazoLimite,
  formatarDataInput,
  parseDataInput,
} from "@/lib/prazos";
import type { SituacaoRecurso, StatusDoc, TipoDoc } from "@/lib/types";
import {
  MEIOS_ENVIO,
  SEGMENTOS,
  SITUACOES_RECURSO,
  STATUS_DOC,
  situacaoRecursoLabel,
} from "@/lib/types";
import { Icon, Spinner } from "./Icon";
import { TipoBadge } from "./TipoBadge";

export type ControleItem = {
  id: string;
  tipo: TipoDoc;
  numero: string;
  condominioId: string | null;
  condominioNome: string;
  unidade: string;
  assunto: string;
  valor: string;
  status: StatusDoc;
  enviadoEm: string | null;
  prazoDias: number | null;
  prazoLimite: string | null;
  meioEnvio: string | null;
  situacaoRecurso: SituacaoRecurso;
  observacaoEnvio: string | null;
  alertaEnviadoEm: string | null;
  criadoEm: string;
  atualizadoEm: string;
};

type FiltroPrazo = "todos" | "vencido" | "vence_breve" | "no_prazo" | "nao_enviado" | "concluido";

type Props = {
  itensIniciais: ControleItem[];
  condominios: { id: string; nome: string }[];
  emailDestino: string;
  supervisora: string;
  emailConfigurado: boolean;
  filtroPrazoInicial?: string;
};

type EdicaoState = {
  status: StatusDoc;
  enviadoEm: string;
  prazoDias: string;
  prazoLimite: string;
  meioEnvio: string;
  situacaoRecurso: SituacaoRecurso;
  observacaoEnvio: string;
};

export function ControleManager({
  itensIniciais,
  condominios,
  emailDestino,
  supervisora,
  emailConfigurado,
  filtroPrazoInicial,
}: Props) {
  const [itens, setItens] = useState<ControleItem[]>(itensIniciais);
  const [tipoFiltro, setTipoFiltro] = useState<"" | TipoDoc>("");
  const [condoFiltro, setCondoFiltro] = useState("");
  const [statusFiltro, setStatusFiltro] = useState<"" | StatusDoc>("");
  const [prazoFiltro, setPrazoFiltro] = useState<FiltroPrazo>(
    filtroPrazoInicial === "vencido" ||
      filtroPrazoInicial === "vence_breve" ||
      filtroPrazoInicial === "no_prazo" ||
      filtroPrazoInicial === "nao_enviado" ||
      filtroPrazoInicial === "concluido"
      ? filtroPrazoInicial
      : "todos",
  );
  const [busca, setBusca] = useState("");

  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [edicao, setEdicao] = useState<EdicaoState | null>(null);
  const [salvandoId, setSalvandoId] = useState<string | null>(null);

  const [enviandoAlerta, setEnviandoAlerta] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  const avaliados = useMemo(
    () =>
      itens.map((i) => ({
        item: i,
        av: avaliarPrazo(i),
      })),
    [itens],
  );

  const vencidos = useMemo(
    () => avaliados.filter((x) => x.av.estado === "vencido"),
    [avaliados],
  );
  const vencemBreve = useMemo(
    () => avaliados.filter((x) => x.av.estado === "vence_hoje" || x.av.estado === "vence_breve"),
    [avaliados],
  );
  const noPrazo = useMemo(
    () => avaliados.filter((x) => x.av.estado === "no_prazo"),
    [avaliados],
  );
  const aguardandoEnvio = useMemo(
    () => avaliados.filter((x) => x.item.status !== "enviado"),
    [avaliados],
  );

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return avaliados.filter(({ item, av }) => {
      if (tipoFiltro && item.tipo !== tipoFiltro) return false;
      if (condoFiltro && item.condominioId !== condoFiltro) return false;
      if (statusFiltro && item.status !== statusFiltro) return false;
      if (prazoFiltro !== "todos") {
        if (prazoFiltro === "vence_breve") {
          if (av.estado !== "vence_hoje" && av.estado !== "vence_breve") return false;
        } else if (av.estado !== prazoFiltro) {
          return false;
        }
      }
      if (q) {
        const alvo = `${item.numero} ${item.condominioNome} ${item.unidade} ${item.assunto} ${item.observacaoEnvio ?? ""}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [avaliados, tipoFiltro, condoFiltro, statusFiltro, prazoFiltro, busca]);

  function iniciarEdicao(item: ControleItem) {
    setEditandoId(item.id);
    setEdicao({
      status: item.status,
      enviadoEm: formatarDataInput(item.enviadoEm),
      prazoDias: item.prazoDias !== null ? String(item.prazoDias) : item.tipo === "notificacao" ? "5" : item.tipo === "multa" ? "10" : "",
      prazoLimite: formatarDataInput(item.prazoLimite),
      meioEnvio: item.meioEnvio ?? "",
      situacaoRecurso: item.situacaoRecurso,
      observacaoEnvio: item.observacaoEnvio ?? "",
    });
  }

  async function salvarEdicao(item: ControleItem) {
    if (!edicao) return;
    setSalvandoId(item.id);
    setMsg(null);
    try {
      const diasNum =
        edicao.prazoDias.trim() !== "" && Number.isFinite(Number(edicao.prazoDias))
          ? Number(edicao.prazoDias)
          : null;
      const r = await fetch(`/api/emitidos/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: edicao.status,
          enviadoEm: edicao.enviadoEm || null,
          prazoDias: item.tipo === "comunicado" ? null : diasNum,
          prazoLimite: item.tipo === "comunicado" ? null : edicao.prazoLimite || null,
          meioEnvio: edicao.meioEnvio || null,
          situacaoRecurso: edicao.situacaoRecurso,
          observacaoEnvio: edicao.observacaoEnvio || null,
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg({ ok: false, texto: j.erro ?? "Não foi possível salvar o controle." });
        return;
      }
      setItens((lista) =>
        lista.map((x) =>
          x.id === item.id
            ? {
                ...x,
                status: j.status,
                enviadoEm: j.enviadoEm ?? null,
                prazoDias: j.prazoDias ?? null,
                prazoLimite: j.prazoLimite ?? null,
                meioEnvio: j.meioEnvio ?? null,
                situacaoRecurso: j.situacaoRecurso,
                observacaoEnvio: j.observacaoEnvio ?? null,
                alertaEnviadoEm: j.alertaEnviadoEm ?? null,
              }
            : x,
        ),
      );
      setEditandoId(null);
      setEdicao(null);
      setMsg({ ok: true, texto: `Controle de ${item.numero} atualizado.` });
    } catch {
      setMsg({ ok: false, texto: "Falha de conexão ao salvar." });
    } finally {
      setSalvandoId(null);
    }
  }

  async function marcarEnviadoHoje(item: ControleItem) {
    setSalvandoId(item.id);
    setMsg(null);
    try {
      const hoje = formatarDataInput(new Date());
      const r = await fetch(`/api/emitidos/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "enviado", enviadoEm: hoje }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg({ ok: false, texto: j.erro ?? "Não foi possível registrar o envio." });
        return;
      }
      setItens((lista) =>
        lista.map((x) =>
          x.id === item.id
            ? {
                ...x,
                status: j.status,
                enviadoEm: j.enviadoEm ?? null,
                prazoDias: j.prazoDias ?? null,
                prazoLimite: j.prazoLimite ?? null,
              }
            : x,
        ),
      );
      setMsg({
        ok: true,
        texto: `${item.numero} marcado como enviado em ${dataCurta(j.enviadoEm)}${
          j.prazoLimite ? ` · prazo limite: ${dataCurta(j.prazoLimite)}` : ""
        }.`,
      });
    } finally {
      setSalvandoId(null);
    }
  }

  function textoRelatorioManual(): string {
    const hoje = dataCurta(new Date());
    const linhas = vencidos.map(
      ({ item, av }) =>
        `- [${SEGMENTOS[item.tipo].nome.toUpperCase()}] ${item.numero} | ${item.condominioNome || "Sem condomínio"} | Unidade: ${item.unidade || "—"} | Assunto: ${item.assunto}${item.valor ? ` | Valor: ${item.valor}` : ""} | Enviado: ${dataCurta(item.enviadoEm)} | Limite: ${dataCurta(item.prazoLimite)} (${av.rotulo})`,
    );
    return [
      `Olá, ${supervisora}!`,
      "",
      `Relatório de notificações e multas com prazo de recurso vencido em ${hoje} (${vencidos.length} item(ns)):`,
      "",
      ...(linhas.length ? linhas : ["Nenhum documento com prazo vencido no momento."]),
      "",
      "Gerencial Governança ADM & Gestão Condominial",
    ].join("\n");
  }

  async function copiarRelatorio() {
    const txt = textoRelatorioManual();
    try {
      await navigator.clipboard.writeText(txt);
      setMsg({ ok: true, texto: "Relatório de vencidos copiado para a área de transferência." });
    } catch {
      setMsg({ ok: false, texto: "Não foi possível copiar automaticamente." });
    }
  }

  async function enviarAlertaPorEmail() {
    setEnviandoAlerta(true);
    setMsg(null);
    try {
      const r = await fetch("/api/alertas/prazos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ incluirJaAlertados: true }),
      });
      const j = await r.json();
      if (!r.ok) {
        setMsg({ ok: false, texto: j.erro ?? "Não foi possível enviar o e-mail." });
        return;
      }
      const agora = new Date().toISOString();
      const idsVencidos = new Set(vencidos.map((v) => v.item.id));
      setItens((lista) =>
        lista.map((x) => (idsVencidos.has(x.id) ? { ...x, alertaEnviadoEm: agora } : x)),
      );
      setMsg({
        ok: true,
        texto: `E-mail enviado para ${j.supervisora} (${j.para}) com ${j.enviados} documento(s) vencido(s) via ${j.via.toUpperCase()}.`,
      });
    } catch {
      setMsg({ ok: false, texto: "Falha de conexão ao enviar o e-mail de alerta." });
    } finally {
      setEnviandoAlerta(false);
    }
  }

  const mailtoHref = `mailto:${encodeURIComponent(emailDestino)}?subject=${encodeURIComponent(
    `[Gerencial] ${vencidos.length} documento(s) com prazo de recurso vencido — ${dataCurta(new Date())}`,
  )}&body=${encodeURIComponent(textoRelatorioManual())}`;

  return (
    <div className="space-y-5">
      {/* Indicadores */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setPrazoFiltro((p) => (p === "vencido" ? "todos" : "vencido"))}
          className={`card p-4 text-left transition hover:border-red-400 ${
            vencidos.length > 0 ? "border-red-200 bg-red-50/70" : ""
          } ${prazoFiltro === "vencido" ? "ring-2 ring-red-400" : ""}`}
        >
          <p className="label !text-red-700">Prazos vencidos</p>
          <p className={`font-display text-[30px] ${vencidos.length > 0 ? "text-red-700" : "text-ink"}`}>
            {vencidos.length}
          </p>
          <p className="text-[11px] text-slate-600">
            Prontos para aplicar multa ou cobrança definitiva
          </p>
        </button>

        <button
          type="button"
          onClick={() => setPrazoFiltro((p) => (p === "vence_breve" ? "todos" : "vence_breve"))}
          className={`card p-4 text-left transition hover:border-brand ${
            prazoFiltro === "vence_breve" ? "ring-2 ring-brand" : ""
          }`}
        >
          <p className="label !text-brand-dark">Vencem hoje / em até 2 dias</p>
          <p className="font-display text-[30px] text-brand-dark">{vencemBreve.length}</p>
          <p className="text-[11px] text-slate-500">Ou com defesa/recurso em análise</p>
        </button>

        <button
          type="button"
          onClick={() => setPrazoFiltro((p) => (p === "no_prazo" ? "todos" : "no_prazo"))}
          className={`card p-4 text-left transition hover:border-success ${
            prazoFiltro === "no_prazo" ? "ring-2 ring-success/40" : ""
          }`}
        >
          <p className="label !text-success">Enviados no prazo</p>
          <p className="font-display text-[30px] text-success">{noPrazo.length}</p>
          <p className="text-[11px] text-slate-500">Aguardando prazo de defesa/recurso</p>
        </button>

        <button
          type="button"
          onClick={() => setPrazoFiltro((p) => (p === "nao_enviado" ? "todos" : "nao_enviado"))}
          className={`card p-4 text-left transition hover:border-ink ${
            prazoFiltro === "nao_enviado" ? "ring-2 ring-ink/30" : ""
          }`}
        >
          <p className="label">Aguardando envio</p>
          <p className="font-display text-[30px] text-ink">{aguardandoEnvio.length}</p>
          <p className="text-[11px] text-slate-500">Rascunhos e documentos a enviar</p>
        </button>
      </section>

      {/* Bloco de alerta por e-mail para Stephany Bridge */}
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-[17px] text-ink">
                Alerta de prazos vencidos por e-mail
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] ${
                  emailConfigurado ? "bg-success-soft text-success" : "bg-brand-soft text-brand-dark"
                }`}
              >
                {emailConfigurado ? "Envio automático ativo" : "Configurar SMTP / Resend"}
              </span>
            </div>
            <p className="mt-1 text-[12.5px] leading-snug text-slate-600">
              Responsável pelo controle: <strong>{supervisora}</strong> (
              <span className="font-mono font-bold text-ink">{emailDestino}</span>). O sistema verifica
              diariamente (08h BRT) todas as <strong>notificações e multas</strong> que ultrapassaram o
              prazo de recurso e envia o resumo por e-mail.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-brand"
              onClick={enviarAlertaPorEmail}
              disabled={enviandoAlerta || vencidos.length === 0}
              title={
                emailConfigurado
                  ? `Enviar relatório com ${vencidos.length} documento(s) vencido(s) para ${emailDestino}`
                  : "Configure SMTP ou Resend em Configurar IA e Alertas para envio direto"
              }
            >
              {enviandoAlerta ? <Spinner /> : <Icon name="bell" />}
              Enviar alerta agora ({vencidos.length})
            </button>
            <a href={mailtoHref} className="btn btn-ghost btn-sm">
              Abrir no e-mail
            </a>
            <button type="button" className="btn btn-ghost btn-sm" onClick={copiarRelatorio}>
              Copiar relatório
            </button>
            <Link href="/configuracoes#email" className="btn btn-ghost btn-sm">
              <Icon name="settings" className="h-3.5 w-3.5" /> Configurar e-mail
            </Link>
          </div>
        </div>
        {msg ? (
          <p
            role="status"
            className={`mt-3 rounded-lg px-3 py-2 text-[12.5px] font-semibold ${
              msg.ok ? "bg-success-soft text-success" : "bg-red-50 text-red-700"
            }`}
          >
            {msg.texto}
          </p>
        ) : null}
      </section>

      {/* Filtros + Tabela completa */}
      <section className="card overflow-hidden">
        <div className="border-b border-line bg-paper/50 p-4">
          <div className="grid gap-2 md:grid-cols-6">
            <input
              className="field md:col-span-2"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar protocolo, condomínio, unidade ou assunto"
              aria-label="Buscar no controle"
            />
            <select
              className="field"
              value={tipoFiltro}
              onChange={(e) => setTipoFiltro(e.target.value as "" | TipoDoc)}
              aria-label="Filtrar por segmento"
            >
              <option value="">Todos os segmentos</option>
              <option value="notificacao">Notificação</option>
              <option value="multa">Multa</option>
              <option value="comunicado">Comunicado</option>
            </select>
            <select
              className="field"
              value={condoFiltro}
              onChange={(e) => setCondoFiltro(e.target.value)}
              aria-label="Filtrar por condomínio"
            >
              <option value="">Todos os condomínios</option>
              {condominios.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
            <select
              className="field"
              value={statusFiltro}
              onChange={(e) => setStatusFiltro(e.target.value as "" | StatusDoc)}
              aria-label="Filtrar por status de envio"
            >
              <option value="">Todos os status</option>
              {STATUS_DOC.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <select
              className="field"
              value={prazoFiltro}
              onChange={(e) => setPrazoFiltro(e.target.value as FiltroPrazo)}
              aria-label="Filtrar por prazo"
            >
              <option value="todos">Todos os prazos</option>
              <option value="vencido">Prazo vencido</option>
              <option value="vence_breve">Vence hoje / em até 2 dias</option>
              <option value="no_prazo">No prazo</option>
              <option value="nao_enviado">Aguardando envio</option>
              <option value="concluido">Concluídos</option>
            </select>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-500">
            <span>
              Exibindo <strong>{filtrados.length}</strong> de {itens.length} documento(s)
            </span>
            {(tipoFiltro || condoFiltro || statusFiltro || prazoFiltro !== "todos" || busca) ? (
              <button
                type="button"
                onClick={() => {
                  setTipoFiltro("");
                  setCondoFiltro("");
                  setStatusFiltro("");
                  setPrazoFiltro("todos");
                  setBusca("");
                }}
                className="font-bold text-brand-dark hover:underline"
              >
                Limpar filtros
              </button>
            ) : null}
          </div>
        </div>

        {filtrados.length === 0 ? (
          <p className="px-4 py-10 text-center text-[13px] text-slate-500">
            Nenhum documento encontrado para os filtros selecionados.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[12px]">
              <thead>
                <tr className="bg-white text-left">
                  {[
                    "Protocolo / Tipo",
                    "Condomínio / Unidade / Assunto",
                    "Envio",
                    "Prazo de recurso",
                    "Situação",
                    "Ações",
                  ].map((h) => (
                    <th
                      key={h}
                      className="border-b border-line px-3 py-2 text-[9px] font-extrabold uppercase tracking-[0.12em] text-slate-400"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtrados.map(({ item, av }) => {
                  const emEdicao = editandoId === item.id && edicao;
                  const badgeCor =
                    av.estado === "vencido"
                      ? "bg-red-50 text-red-700 border border-red-200"
                      : av.estado === "vence_hoje" || av.estado === "vence_breve"
                        ? "bg-brand-soft text-brand-dark border border-brand/40"
                        : av.estado === "no_prazo" || av.estado === "concluido"
                          ? "bg-success-soft text-success"
                          : "bg-paper text-slate-500";
                  return (
                    <tr
                      key={item.id}
                      className={`align-top transition ${
                        av.estado === "vencido" ? "bg-red-50/35 hover:bg-red-50/60" : "hover:bg-brand-soft/30"
                      }`}
                    >
                      <td className="border-b border-line px-3 py-2.5 whitespace-nowrap">
                        <span className="block font-mono text-[11px] font-bold text-ink">
                          {item.numero}
                        </span>
                        <span className="mt-1 inline-block">
                          <TipoBadge tipo={item.tipo} />
                        </span>
                      </td>
                      <td className="max-w-[300px] border-b border-line px-3 py-2.5">
                        <Link
                          href={`/${SEGMENTOS[item.tipo].slug}?id=${item.id}`}
                          className="block font-bold text-ink hover:text-brand-dark hover:underline"
                        >
                          {item.condominioNome || "Sem condomínio"}
                        </Link>
                        {item.unidade ? (
                          <span className="block text-[11px] font-semibold text-brand-dark">
                            {item.unidade}
                          </span>
                        ) : null}
                        <span className="block truncate text-[11.5px] text-slate-600">
                          {item.assunto}
                        </span>
                        {item.valor ? (
                          <span className="block text-[11px] font-bold text-ink">{item.valor}</span>
                        ) : null}
                        {item.observacaoEnvio ? (
                          <span className="mt-1 block text-[10.5px] italic text-slate-500">
                            Obs.: {item.observacaoEnvio}
                          </span>
                        ) : null}
                      </td>
                      <td className="border-b border-line px-3 py-2.5 whitespace-nowrap">
                        {emEdicao ? (
                          <div className="space-y-1.5 min-w-[140px]">
                            <select
                              className="field !py-1 !text-[11.5px]"
                              value={edicao.status}
                              onChange={(e) =>
                                setEdicao((s) =>
                                  s ? { ...s, status: e.target.value as StatusDoc } : s,
                                )
                              }
                            >
                              {STATUS_DOC.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="date"
                              className="field !py-1 !text-[11.5px]"
                              value={edicao.enviadoEm}
                              onChange={(e) => {
                                const dtStr = e.target.value;
                                setEdicao((s) => {
                                  if (!s) return s;
                                  let novoLim = s.prazoLimite;
                                  const dt = parseDataInput(dtStr);
                                  const dias = Number(s.prazoDias);
                                  if (item.tipo !== "comunicado" && dt && s.prazoDias.trim() !== "" && Number.isFinite(dias)) {
                                    novoLim = formatarDataInput(calcularPrazoLimite(dt, dias));
                                  }
                                  return {
                                    ...s,
                                    enviadoEm: dtStr,
                                    status: dtStr ? "enviado" : s.status,
                                    prazoLimite: novoLim,
                                  };
                                });
                              }}
                            />
                            <select
                              className="field !py-1 !text-[11.5px]"
                              value={edicao.meioEnvio}
                              onChange={(e) =>
                                setEdicao((s) => (s ? { ...s, meioEnvio: e.target.value } : s))
                              }
                            >
                              <option value="">Meio de envio…</option>
                              {MEIOS_ENVIO.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <>
                            <span className="block font-semibold text-ink">
                              {item.status === "enviado"
                                ? `Enviado em ${dataCurta(item.enviadoEm)}`
                                : item.status === "a_enviar"
                                  ? "A enviar"
                                  : "Rascunho"}
                            </span>
                            {item.meioEnvio ? (
                              <span className="block text-[11px] text-slate-500">
                                Via {item.meioEnvio}
                              </span>
                            ) : null}
                          </>
                        )}
                      </td>
                      <td className="border-b border-line px-3 py-2.5">
                        {emEdicao && item.tipo !== "comunicado" ? (
                          <div className="space-y-1.5 min-w-[145px]">
                            <input
                              type="number"
                              min={0}
                              max={365}
                              placeholder="Prazo (dias)"
                              className="field !py-1 !text-[11.5px]"
                              value={edicao.prazoDias}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEdicao((s) => {
                                  if (!s) return s;
                                  let novoLim = s.prazoLimite;
                                  const dt = parseDataInput(s.enviadoEm);
                                  const dias = Number(val);
                                  if (dt && val.trim() !== "" && Number.isFinite(dias)) {
                                    novoLim = formatarDataInput(calcularPrazoLimite(dt, dias));
                                  }
                                  return { ...s, prazoDias: val, prazoLimite: novoLim };
                                });
                              }}
                            />
                            <input
                              type="date"
                              className="field !py-1 !text-[11.5px]"
                              value={edicao.prazoLimite}
                              onChange={(e) =>
                                setEdicao((s) => (s ? { ...s, prazoLimite: e.target.value } : s))
                              }
                            />
                          </div>
                        ) : item.tipo === "comunicado" ? (
                          <span className="text-[11px] text-slate-400">Sem prazo de recurso</span>
                        ) : (
                          <>
                            <span className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-bold ${badgeCor}`}>
                              {av.rotulo}
                            </span>
                            {item.prazoLimite ? (
                              <span className="mt-1 block text-[11px] text-slate-600">
                                Limite: <strong>{dataCurta(item.prazoLimite)}</strong>
                                {item.prazoDias !== null ? ` (${item.prazoDias}d)` : ""}
                              </span>
                            ) : null}
                            {item.alertaEnviadoEm ? (
                              <span className="block text-[10px] text-slate-400">
                                Alertado em {dataCurta(item.alertaEnviadoEm)}
                              </span>
                            ) : null}
                          </>
                        )}
                      </td>
                      <td className="border-b border-line px-3 py-2.5">
                        {emEdicao ? (
                          <div className="space-y-1.5 min-w-[160px]">
                            {item.tipo !== "comunicado" ? (
                              <select
                                className="field !py-1 !text-[11.5px]"
                                value={edicao.situacaoRecurso}
                                onChange={(e) =>
                                  setEdicao((s) =>
                                    s ? { ...s, situacaoRecurso: e.target.value as SituacaoRecurso } : s,
                                  )
                                }
                              >
                                {SITUACOES_RECURSO.filter((x) => x.id !== "informativo").map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.label}
                                  </option>
                                ))}
                              </select>
                            ) : null}
                            <input
                              className="field !py-1 !text-[11.5px]"
                              placeholder="Observação do envio…"
                              value={edicao.observacaoEnvio}
                              onChange={(e) =>
                                setEdicao((s) => (s ? { ...s, observacaoEnvio: e.target.value } : s))
                              }
                            />
                          </div>
                        ) : (
                          <span className="text-[11.5px] font-semibold text-ink">
                            {situacaoRecursoLabel(item.situacaoRecurso)}
                          </span>
                        )}
                      </td>
                      <td className="border-b border-line px-3 py-2.5 text-right whitespace-nowrap">
                        {emEdicao ? (
                          <div className="flex flex-col items-end gap-1">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => salvarEdicao(item)}
                              disabled={salvandoId === item.id}
                            >
                              {salvandoId === item.id ? <Spinner className="h-3 w-3" /> : <Icon name="save" className="h-3 w-3" />}
                              Salvar
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => {
                                setEditandoId(null);
                                setEdicao(null);
                              }}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap justify-end gap-1">
                            {item.status !== "enviado" ? (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => marcarEnviadoHoje(item)}
                                disabled={salvandoId === item.id}
                                title="Registrar como enviado hoje e iniciar contagem do prazo"
                              >
                                {salvandoId === item.id ? <Spinner className="h-3 w-3" /> : <Icon name="check" className="h-3 w-3" />}
                                Enviado hoje
                              </button>
                            ) : null}
                            {item.tipo === "notificacao" && av.estado === "vencido" ? (
                              <Link
                                href={`/multa?novo=1&origem=${item.id}`}
                                className="btn btn-brand btn-sm"
                                title="Abrir nova multa preenchida a partir desta notificação"
                              >
                                <Icon name="gavel" className="h-3 w-3" /> Aplicar multa
                              </Link>
                            ) : null}
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => iniciarEdicao(item)}
                            >
                              <Icon name="edit" className="h-3 w-3" /> Editar
                            </button>
                            <Link
                              href={`/${SEGMENTOS[item.tipo].slug}?id=${item.id}`}
                              className="btn btn-ghost btn-sm"
                            >
                              Abrir
                            </Link>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
