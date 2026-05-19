
import OpenAI from "openai";
import { BaseLLMClient, LLMResponse } from "./base";

export class OpenAIAdapter extends BaseLLMClient {
  private openai: OpenAI;

  constructor(apiKey: string, baseURL?: string) {
    super();
    this.openai = new OpenAI({
      apiKey,
      baseURL: baseURL || undefined
    });
  }

  async generate(prompt: string, modelName: string): Promise<LLMResponse> {
    const response = await this.openai.chat.completions.create({
      model: modelName,
      messages: [{ role: "user", content: prompt }],
    });

    return {
      text: response.choices[0].message.content || "",
      usage: {
        input_tokens: response.usage?.prompt_tokens || 0,
        output_tokens: response.usage?.completion_tokens || 0
      }
    };
  }

  async *generateStream(
    prompt: string, 
    modelName: string, 
    signal?: AbortSignal
  ): AsyncGenerator<LLMResponse, void, unknown> {
    const stream = await this.openai.chat.completions.create({
      model: modelName,
      messages: [{ role: "user", content: prompt }],
      stream: true,
      stream_options: { include_usage: true }
    });

    let fullText = "";
    let usage = { input_tokens: 0, output_tokens: 0 };

    for await (const chunk of stream) {
      if (signal?.aborted) break;

      const content = chunk.choices[0]?.delta?.content || "";
      fullText += content;

      if (chunk.usage) {
        usage = {
          input_tokens: chunk.usage.prompt_tokens,
          output_tokens: chunk.usage.completion_tokens
        };
      }

      yield {
        text: fullText,
        usage
      };
    }
  }
}
