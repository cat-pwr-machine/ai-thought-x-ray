
import Anthropic from "@anthropic-ai/sdk";
import { BaseLLMClient, LLMResponse } from "./base";

export class AnthropicAdapter extends BaseLLMClient {
  private anthropic: Anthropic;

  constructor(apiKey: string) {
    super();
    this.anthropic = new Anthropic({
      apiKey
    });
  }

  async generate(prompt: string, modelName: string): Promise<LLMResponse> {
    const response = await this.anthropic.messages.create({
      model: modelName,
      max_tokens: 4096,
      messages: [{ role: "user", content: prompt }],
    });

    // Anthropic's text content is in an array of blocks
    const textContent = response.content
      .filter(block => block.type === 'text')
      .map(block => (block as any).text)
      .join("");

    return {
      text: textContent,
      usage: {
        input_tokens: response.usage.input_tokens || 0,
        output_tokens: response.usage.output_tokens || 0
      }
    };
  }

  async *generateStream(
    prompt: string, 
    modelName: string, 
    signal?: AbortSignal
  ): AsyncGenerator<LLMResponse, void, unknown> {
    const stream = await this.anthropic.messages.create({
      model: modelName,
      max_tokens: 4096,
      messages: [{ role: "user", content: prompt }],
      stream: true,
    });

    let fullText = "";
    let usage = { input_tokens: 0, output_tokens: 0 };

    for await (const chunk of stream) {
      if (signal?.aborted) break;

      if (chunk.type === 'content_block_delta' && chunk.delta.type === 'text_delta') {
        fullText += chunk.delta.text;
      }

      if (chunk.type === 'message_start') {
        usage.input_tokens = chunk.message.usage.input_tokens;
      }
      
      if (chunk.type === 'message_delta') {
         usage.output_tokens = chunk.usage.output_tokens;
      }

      yield {
        text: fullText,
        usage: { ...usage }
      };
    }
  }
}
