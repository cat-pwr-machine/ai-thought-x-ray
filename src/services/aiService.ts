// クライアントサイドではSDKを使用せず、サーバーAPiを呼び出すように変更
export interface LogEntry {
  model_name: string;
  input_text: string;
  output_text: string;
  token_usage: {
    prompt_tokens?: number;
    candidates_tokens?: number;
    total_tokens?: number;
    cost_jpy?: number;
  };
  metadata?: any;
}

/**
 * AI通信をラップし、入出力をSQLiteに保存するためのサービス
 * 実装詳細はサーバー側に移譲されています
 */
export class AIWrapper {
  /**
   * 利用可能なモデルリストをバックエンドから取得
   */
  async fetchModels() {
    const response = await fetch("/api/models");
    if (!response.ok) throw new Error("Failed to fetch models");
    return await response.json();
  }

  /**
   * カスタムモデルを登録
   */
  async registerModel(data: any) {
    const response = await fetch("/api/models/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || "Registration failed");
    }
    return await response.json();
  }

  /**
   * カスタムモデルを削除
   */
  async deleteModel(id: number) {
    const response = await fetch(`/api/models/${id}`, {
      method: "DELETE"
    });
    if (!response.ok) throw new Error("Deletion failed");
    return await response.json();
  }

  /**
   * サーバーサイドAPIをストリーミングで呼び出す
   */
  async *generateWithXRayStream(prompt: string, modelName: string = "gemini-3-flash-preview", signal?: AbortSignal, parentId?: number, nodeIndex?: number, provider: string = "gemini") {
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, modelName, parentId, nodeIndex, provider }),
        signal: signal
      });

      if (!response.ok) {
        throw new Error("Generation failed");
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let fullText = "";

      if (!reader) throw new Error("No reader available");

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        fullText += decoder.decode(value, { stream: true });
        
        yield {
          text: fullText,
          parsed: this.parseThoughts(fullText),
          isDone: false
        };
      }

      // 最終状態を返す (トークン使用量などはサーバー側で保存済みだが、UI表示用に必要なら後で調整)
      yield {
        text: fullText,
        parsed: this.parseThoughts(fullText),
        isDone: true
      };
    } catch (error) {
      console.error("AI Stream Error:", error);
      throw error;
    }
  }

  /**
   * 互換性のための同期メソッド (内部でストリームを使用)
   */
  async generateWithXRay(prompt: string, modelName: string = "gemini-3-flash-preview") {
    const stream = this.generateWithXRayStream(prompt, modelName);
    let lastUpdate: any = null;
    for await (const update of stream) {
      lastUpdate = update;
    }
    return lastUpdate;
  }

  /**
   * タグをパースして構造化データにする
   * 閉じタグがない場合（ストリーミング中）も対応
   */
  private parseThoughts(text: string) {
    const tags = ["thought", "plan", "action"];
    const steps: { type: string; content: string }[] = [];
    const health: Record<string, "missing" | "open" | "closed"> = {};
    
    // 全体のパース結果（互換用）
    const parsed: Record<string, string> = {
      thought: "",
      plan: "",
      action: ""
    };

    tags.forEach(tag => {
      const startTag = `<${tag}>`;
      const endTag = `</${tag}>`;
      const startIndex = text.indexOf(startTag);
      
      if (startIndex !== -1) {
        const contentStart = startIndex + startTag.length;
        const endIndex = text.indexOf(endTag, contentStart);
        
        if (endIndex === -1) {
          health[tag] = "open";
          const content = text.substring(contentStart).trim();
          parsed[tag] = content;
          if (content) steps.push({ type: tag, content });
        } else {
          health[tag] = "closed";
          const content = text.substring(contentStart, endIndex).trim();
          parsed[tag] = content;
          if (content) steps.push({ type: tag, content });
        }
      } else {
        health[tag] = "missing";
      }
    });

    return { 
      ...parsed,
      steps,
      health,
      mermaid: this.generateMermaid(steps)
    };
  }

  /**
   * ステップ配列からMermaidのフローチャート構文を生成する
   */
  private generateMermaid(steps: { type: string; content: string }[]) {
    if (steps.length === 0) return "";
    
    // MermaidのIDとして使えない文字をエスケープ
    const escapeChar = (str: string) => str
      .replace(/"/g, "'")
      .replace(/[\[\]\(\)\{\}\<\>\&\#\;]/g, " ")
      .replace(/\n/g, "<br/>");

    let graph = "graph TD\n";
    
    // ノードの定義
    graph += "  Start((START))\n";
    steps.forEach((step, index) => {
      const id = `Node${index}`;
      const contentLimit = 40;
      const label = escapeChar(step.content.substring(0, contentLimit)) + (step.content.length > contentLimit ? "..." : "");
      graph += `  ${id}["${step.type.toUpperCase()}<br/>${label}"]\n`;
    });
    graph += "  End((END))\n";

    // 接続の定義
    graph += "  Start --> Node0\n";
    for (let i = 0; i < steps.length - 1; i++) {
      graph += `  Node${i} --> Node${i + 1}\n`;
    }
    graph += `  Node${steps.length - 1} --> End\n`;

    // スタイルの定義
    steps.forEach((step, index) => {
      const id = `Node${index}`;
      const style = step.type === "thought" ? "fill:#3b82f6,color:#fff,stroke:#141414,stroke-width:2px" : 
                    step.type === "plan" ? "fill:#10b981,color:#fff,stroke:#141414,stroke-width:2px" : 
                    "fill:#141414,color:#fff,stroke:#888,stroke-width:2px";
      graph += `  style ${id} ${style}\n`;
    });

    return graph;
  }

  /**
   * 保存されているログの一覧を取得する
   */
  async getLogs() {
    try {
      const response = await fetch("/api/logs");
      return await response.json();
    } catch (error) {
      console.error("Failed to fetch logs:", error);
      return [];
    }
  }

  /**
   * 全てのログを削除する
   */
  async clearLogs() {
    try {
      await fetch("/api/logs", { method: "DELETE" });
      return true;
    } catch (error) {
      console.error("Failed to clear logs:", error);
      return false;
    }
  }

  /**
   * バックグランドのAPIを叩いてログを保存する (旧)
   */
  private async saveLog(log: LogEntry) {
    try {
      await fetch("/api/logs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(log),
      });
    } catch (error) {
      console.error("Failed to sync log to SQLite:", error);
    }
  }
}

export const aiWrapper = new AIWrapper();
