"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { prepararLogo } from "@/lib/imagens";
import { Icon, Spinner } from "./Icon";

const LIMITE_MB = 3;

export function LogoUpload({
  condominioId,
  temLogo,
}: {
  condominioId: string;
  temLogo: boolean;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [nonce, setNonce] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  async function enviar(file: File) {
    setEnviando(true);
    setMsg(null);
    try {
      const png = await prepararLogo(file);
      if (png.size > LIMITE_MB * 1024 * 1024) {
        setMsg({ ok: false, texto: `A logo convertida ficou maior que ${LIMITE_MB} MB.` });
        return;
      }

      const fd = new FormData();
      fd.append("arquivo", png);
      const r = await fetch(`/api/condominios/${condominioId}/logo`, {
        method: "POST",
        body: fd,
      });
      const j = (await r.json().catch(() => ({}))) as { erro?: string };
      if (!r.ok) {
        setMsg({ ok: false, texto: j.erro ?? "Não foi possível enviar a logo." });
        return;
      }
      setNonce((n) => n + 1);
      setMsg({
        ok: true,
        texto: "Logo atualizada. Ela entra automaticamente no cabeçalho dos documentos.",
      });
      router.refresh();
    } catch (e) {
      setMsg({
        ok: false,
        texto: e instanceof Error ? e.message : "Não foi possível ler esta imagem.",
      });
    } finally {
      setEnviando(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  // Colar imagem da área de transferência (Ctrl+V) na página do condomínio.
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const arquivo = Array.from(event.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith("image/"),
      );
      if (arquivo) {
        event.preventDefault();
        void enviar(arquivo);
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [condominioId]);

  async function remover() {
    if (!window.confirm("Remover a logo deste condomínio?")) return;
    setEnviando(true);
    const r = await fetch(`/api/condominios/${condominioId}/logo`, { method: "DELETE" });
    setEnviando(false);
    if (r.ok) {
      setNonce((n) => n + 1);
      setMsg({ ok: true, texto: "Logo removida. Os documentos voltam ao logo Gerencial." });
      router.refresh();
    } else {
      setMsg({ ok: false, texto: "Não foi possível remover." });
    }
  }

  const logoUrl = `/api/condominios/${condominioId}/logo?v=${nonce}`;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <div
          role="button"
          tabIndex={0}
          aria-label="Logo do condomínio. Arraste, cole ou clique para enviar."
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            setArrastando(true);
          }}
          onDragLeave={() => setArrastando(false)}
          onDrop={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            setArrastando(false);
            const arquivo = e.dataTransfer.files?.[0];
            if (arquivo) void enviar(arquivo);
          }}
          className={`grid h-28 w-44 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg border-2 border-dashed bg-white p-1 text-center transition ${
            arrastando ? "border-brand bg-brand-soft" : "border-line hover:border-brand/60"
          }`}
        >
          {temLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={nonce}
              src={logoUrl}
              alt="Logo do condomínio"
              className="max-h-[104px] max-w-[168px] object-contain"
            />
          ) : (
            <span className="flex flex-col items-center gap-1 px-2 text-[10.5px] font-semibold text-slate-400">
              {enviando ? <Spinner className="h-5 w-5" /> : <Icon name="upload" className="h-5 w-5" />}
              {arrastando ? "Solte a logo aqui" : "Arraste, cole ou clique"}
            </span>
          )}
        </div>

        <div className="min-w-[220px] flex-1">
          <p className="text-[13px] font-bold text-ink">Logo do condomínio</p>
          <p className="mb-2 max-w-sm text-[11.5px] leading-snug text-slate-500">
            Arraste a imagem para a caixa, pressione <strong>Ctrl+V</strong> para colar ou clique para
            selecionar. PNG, JPG, WEBP ou SVG; tudo é ajustado para PNG automaticamente.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn btn-ghost btn-sm">
              {enviando ? <Spinner className="h-3.5 w-3.5" /> : <Icon name="upload" className="h-3.5 w-3.5" />}
              {temLogo ? "Trocar logo" : "Enviar logo"}
              <input
                ref={inputRef}
                type="file"
                className="hidden"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void enviar(f);
                }}
              />
            </label>
            {temLogo ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={remover} disabled={enviando}>
                <Icon name="trash" className="h-3.5 w-3.5" /> Remover
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {msg ? (
        <p
          role="status"
          className={`mt-3 rounded-lg px-3 py-2 text-[12px] font-semibold ${
            msg.ok ? "bg-success-soft text-success" : "bg-red-50 text-red-700"
          }`}
        >
          {msg.texto}
        </p>
      ) : null}
    </div>
  );
}
