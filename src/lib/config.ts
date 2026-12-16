import { eq } from "drizzle-orm";
import { db } from "@/db";
import { configuracoes } from "@/db/schema";
import { MODELO_AUTO } from "./modelos-gemini";

export { MODELOS_GEMINI, MODELO_AUTO } from "./modelos-gemini";

export const MODELO_IA_PADRAO = MODELO_AUTO;

export async function lerConfig(chave: string): Promise<string | null> {
  const [row] = await db
    .select({ valor: configuracoes.valor })
    .from(configuracoes)
    .where(eq(configuracoes.chave, chave))
    .limit(1);
  return row?.valor ?? null;
}

export async function gravarConfig(chave: string, valor: string | null): Promise<void> {
  if (!valor) {
    await db.delete(configuracoes).where(eq(configuracoes.chave, chave));
    return;
  }
  await db
    .insert(configuracoes)
    .values({ chave, valor })
    .onConflictDoUpdate({ target: configuracoes.chave, set: { valor } });
}

export type IaConfig = {
  apiKey: string | null;
  model: string;
  origem: "banco" | "ambiente" | null;
};

export async function getIaConfig(): Promise<IaConfig> {
  const [chaveBanco, modelo] = await Promise.all([
    lerConfig("gemini_api_key"),
    lerConfig("gemini_model"),
  ]);
  const chaveEnv = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || null;
  const apiKey = chaveBanco || chaveEnv;
  const modeloBruto = modelo || process.env.GEMINI_MODEL || MODELO_IA_PADRAO;
  // O padrão das versões anteriores era um modelo fixo; migre para a cadeia
  // automática com os modelos novos sem exigir nova configuração manual.
  const model = modeloBruto === "gemini-3.1-flash-lite" ? MODELO_AUTO : modeloBruto;
  return {
    apiKey,
    model,
    origem: chaveBanco ? "banco" : chaveEnv ? "ambiente" : null,
  };
}

export function mascararChave(chave: string | null): string {
  if (!chave) return "";
  if (chave.length <= 8) return "••••••••";
  return `${chave.slice(0, 4)}••••••••${chave.slice(-4)}`;
}
