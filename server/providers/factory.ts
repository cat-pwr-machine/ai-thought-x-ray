
import { BaseLLMClient } from "./base";
import { GeminiAdapter } from "./gemini";
import { OpenAIAdapter } from "./openai";
import { AnthropicAdapter } from "./anthropic";

type AdapterConstructor = new (apiKey: string) => BaseLLMClient;

export class LLMFactory {
  private static instances: Map<string, BaseLLMClient> = new Map();
  private static registry: Map<string, AdapterConstructor> = new Map<string, AdapterConstructor>([
    ["gemini", GeminiAdapter],
    ["openai", OpenAIAdapter],
    ["anthropic", AnthropicAdapter]
  ]);

  static getClient(providerName?: string): BaseLLMClient {
    const provider = (providerName || process.env.LLM_PROVIDER || 'gemini').toLowerCase();
    
    if (this.instances.has(provider)) {
      return this.instances.get(provider)!;
    }

    const AdapterClass = this.registry.get(provider);
    if (!AdapterClass) {
      throw new Error(`Unsupported LLM provider: ${provider}`);
    }

    const envKey = `${provider.toUpperCase()}_API_KEY`;
    const apiKey = process.env[envKey];

    if (!apiKey) {
      throw new Error(`${envKey} is not defined in environment variables.`);
    }

    const client = new AdapterClass(apiKey);
    this.instances.set(provider, client);
    
    console.log(`LLM Provider initialized: ${provider}`);
    return client;
  }

  /**
   * 任意のプロバイダーと設定でクライアントを取得する (レジストリ用)
   */
  static getCustomClient(providerType: string, apiKey: string, baseUrl?: string): BaseLLMClient {
    const cacheKey = `registry_${providerType}_${baseUrl || 'default'}_${apiKey.slice(-4)}`;
    if (this.instances.has(cacheKey)) {
      return this.instances.get(cacheKey)!;
    }

    const type = providerType.toLowerCase();
    const AdapterClass = this.registry.get(type);

    if (!AdapterClass) {
      throw new Error(`Unsupported provider type: ${providerType}`);
    }

    // OpenAI互換として扱うプロバイダーのリスト
    const openAICompatibleTypes = ['openai', 'custom', 'xai', 'mistral', 'deepseek', 'perplexity', 'groq'];
    
    let client: BaseLLMClient;
    if (openAICompatibleTypes.includes(type)) {
       client = new OpenAIAdapter(apiKey, baseUrl);
    } else if (type === 'gemini') {
       client = new GeminiAdapter(apiKey);
    } else if (type === 'anthropic') {
       client = new AnthropicAdapter(apiKey);
    } else {
       throw new Error(`Unsupported provider type: ${providerType}`);
    }

    this.instances.set(cacheKey, client);
    return client;
  }

  /**
   * 新しいプロバイダーを動的に登録する
   */
  static registerProvider(name: string, adapter: AdapterConstructor) {
    this.registry.set(name.toLowerCase(), adapter);
  }
}
