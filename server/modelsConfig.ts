
export interface ModelInfo {
  id: string;
  name: string;
  inputCost1M: number; // USD per 1M tokens
  outputCost1M: number; // USD per 1M tokens
}

export interface ProviderInfo {
  id: string;
  name: string;
  models: ModelInfo[];
}

export const MODELS_CONFIG: ProviderInfo[] = [
  {
    id: "gemini",
    name: "Google Gemini",
    models: [
      { id: "gemini-3-flash-preview", name: "Gemini 3 Flash", inputCost1M: 0.1, outputCost1M: 0.4 },
      { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro", inputCost1M: 1.25, outputCost1M: 5.0 },
      { id: "gemini-1.5-flash", name: "Gemini 1.5 Flash", inputCost1M: 0.075, outputCost1M: 0.3 },
      { id: "gemini-1.5-pro", name: "Gemini 1.5 Pro", inputCost1M: 1.25, outputCost1M: 5.0 },
    ]
  },
  {
    id: "openai",
    name: "OpenAI",
    models: [
      { id: "gpt-4o", name: "GPT-4o", inputCost1M: 5.0, outputCost1M: 15.0 },
      { id: "gpt-4o-mini", name: "GPT-4o mini", inputCost1M: 0.15, outputCost1M: 0.6 },
      { id: "o1-preview", name: "o1-preview", inputCost1M: 15.0, outputCost1M: 60.0 },
      { id: "o1-mini", name: "o1-mini", inputCost1M: 3.0, outputCost1M: 12.0 },
    ]
  }
];

export function getModelPricing(modelId: string) {
  for (const provider of MODELS_CONFIG) {
    const model = provider.models.find(m => m.id === modelId);
    if (model) {
      return { in: model.inputCost1M, out: model.outputCost1M };
    }
  }
  // Default fallback (Gemini Flash prices)
  return { in: 0.1, out: 0.4 };
}
