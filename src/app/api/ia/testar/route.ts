import { NextResponse } from "next/server";
import { erroDeExcecao } from "@/lib/api";
import { chamarGeminiComModelo } from "@/lib/gemini";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST() {
  try {
    const r = await chamarGeminiComModelo({
      parts: [{ text: "Responda somente com a palavra: OK" }],
      temperature: 0,
      timeoutMs: 45_000,
    });
    return NextResponse.json({
      ok: true,
      modelo: r.modelo,
      modelosTentados: r.modelosTentados,
      resposta: r.texto.slice(0, 40),
    });
  } catch (e) {
    return erroDeExcecao(e);
  }
}
