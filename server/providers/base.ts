
export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
}

export interface LLMResponse {
  text: string;
  usage: TokenUsage;
}

export abstract class BaseLLMClient {
  /**
   * 単発の生成リクエスト。
   * 要件に合わせ、テキストと使用トークン量を返します。
   */
  abstract generate(prompt: string, model: string): Promise<LLMResponse>;

  /**
   * ストリーミング生成リクエスト。
   * X-Rayシステムのリアルタイム表示に使用します。
   */
  abstract generateStream(
    prompt: string, 
    model: string, 
    signal?: AbortSignal
  ): AsyncGenerator<LLMResponse, void, unknown>;
}
