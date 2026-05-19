
import { GoogleGenAI } from "@google/genai";
import { BaseLLMClient, LLMResponse } from "./base";

export class GeminiAdapter extends BaseLLMClient {
  private genAI: any;

  constructor(apiKey: string) {
    super();
    // オブジェクト形式で初期化が必要
    this.genAI = new GoogleGenAI({ 
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build-adapter',
        }
      }
    });
  }

  async generate(prompt: string, modelName: string): Promise<LLMResponse> {
    const result = await (this.genAI.models as any).generateContent({
      model: modelName,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    });
    
    return {
      text: result.text,
      usage: {
        input_tokens: result.usageMetadata?.promptTokenCount || 0,
        output_tokens: result.usageMetadata?.candidatesTokenCount || 0
      }
    };
  }

  async *generateStream(
    prompt: string, 
    modelName: string, 
    signal?: AbortSignal
  ): AsyncGenerator<LLMResponse, void, unknown> {
    const responseStream = await (this.genAI.models as any).generateContentStream({ 
      model: modelName,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    });

    let fullText = "";
    
    for await (const chunk of responseStream) {
      if (signal?.aborted) break;

      const chunkText = (chunk as any).text;
      fullText += chunkText;

      yield {
        text: fullText,
        usage: {
          input_tokens: (chunk as any).usageMetadata?.promptTokenCount || 0, 
          output_tokens: (chunk as any).usageMetadata?.candidatesTokenCount || 0
        }
      };
    }
  }
}
