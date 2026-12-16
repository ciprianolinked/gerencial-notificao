export const MODELO_AUTO = "auto";

/**
 * Cadeia de modelos usada no modo automático. Os dois primeiros são os pedidos
 * pelo usuário; os demais servem como alternativas estáveis se o provedor ou
 * um modelo específico estiver lento/sobrecarregado.
 */
export const MODELOS_GEMINI = [
  {
    id: "gemini-4-hydrogen",
    nome: "Gemini 4 Hydrogen",
    descricao: "Equilíbrio entre velocidade e inteligência",
    destaque: true,
  },
  {
    id: "gemini-3.5-flash-lite",
    nome: "Gemini 3.5 Flash-Lite",
    descricao: "O mais rápido e econômico",
    destaque: true,
  },
  { id: "gemini-3.8-flash", nome: "Gemini 3.8 Flash", descricao: "Alta qualidade e multimodal" },
  { id: "gemini-3.6-flash", nome: "Gemini 3.6 Flash", descricao: "Equilíbrio entre velocidade e qualidade" },
  { id: "gemini-3.1-flash-lite", nome: "Gemini 3.1 Flash-Lite", descricao: "Rápido para documentos longos" },
  { id: "gemini-2.5-flash-lite", nome: "Gemini 2.5 Flash-Lite", descricao: "Alternativa legada estável" },
] as const;
