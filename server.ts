import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import cors from "cors";
import { LLMFactory } from "./server/providers/factory";
import { MODELS_CONFIG, getModelPricing } from "./server/modelsConfig";

// SQLiteデータベースの初期化
const DB_PATH = process.env.SQLITE_DB_PATH || "sessions.db";

// ディレクトリが存在しない場合は作成（Docker Volume等でのエラー防止）
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir) && dbDir !== ".") {
  console.log(`Creating database directory: ${dbDir}`);
  fs.mkdirSync(dbDir, { recursive: true });
}

console.log(`Initializing database at ${DB_PATH}...`);
const db = new Database(DB_PATH);
try {
  db.pragma('journal_mode = WAL');
  console.log("Database set to WAL mode.");
} catch (e) {
  console.error("Failed to set WAL mode:", e);
}

// テーブルの作成
console.log("Ensuring tables and indexes exist...");
try {
  // 思考ログ保存用
  db.exec(`
    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parent_id INTEGER DEFAULT NULL,
      session_id TEXT DEFAULT NULL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      model_name TEXT,
      input_text TEXT,
      output_text TEXT,
      token_usage TEXT, -- JSON文字列として保存
      metadata TEXT,     -- 思考プロセスのパース結果などを将来的に保存
      FOREIGN KEY(parent_id) REFERENCES logs(id)
    );
    
    CREATE TABLE IF NOT EXISTS custom_models (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      display_name TEXT NOT NULL,
      provider_type TEXT NOT NULL DEFAULT 'openai',
      base_url TEXT DEFAULT NULL,
      api_key TEXT NOT NULL,
      model_name TEXT NOT NULL,
      input_cost_1k REAL DEFAULT 0,
      output_cost_1k REAL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(display_name)
    );

    CREATE INDEX IF NOT EXISTS idx_logs_parent_id ON logs(parent_id);
    CREATE INDEX IF NOT EXISTS idx_logs_session_id ON logs(session_id);
  `);
  console.log("Table schemas verified.");
} catch (e) {
  console.error("Database initialization error:", e);
}

// 既存ユーザー向けのマイグレーション
const migrations = [
  { table: 'logs', column: 'parent_id', type: 'INTEGER DEFAULT NULL' },
  { table: 'logs', column: 'session_id', type: 'TEXT DEFAULT NULL' },
  { table: 'custom_models', column: 'provider_type', type: "TEXT NOT NULL DEFAULT 'openai'" }
];

for (const m of migrations) {
  try {
    db.exec(`ALTER TABLE ${m.table} ADD COLUMN ${m.column}`);
  } catch (e) {}
}

// 思考の無限ループ（重複）を検知する関数
function detectInfiniteLoop(text: string): { detected: boolean; reason: string } {
  // 思考タグの中身をチェック
  const thoughtMatch = text.match(/<thought>([\s\S]*?)(?:<\/thought>|$)/g);
  if (!thoughtMatch) return { detected: false, reason: "" };

  const thoughts = thoughtMatch.map(m => m.replace(/<\/?thought>/g, "").trim()).filter(t => t.length > 30);
  
  // 類似度比較 (簡易的な完全一致チェック)
  for (let i = 0; i < thoughts.length; i++) {
    for (let j = i + 1; j < thoughts.length; j++) {
      if (thoughts[i] === thoughts[j]) {
        return { detected: true, reason: "思考ノードの完全重複（ループ）" };
      }
    }
  }

  // 異常な連続文字の繰り返し (例: あああああ...)
  if (/(.)\1{30,}/.test(text)) {
    return { detected: true, reason: "文字列の異常な反復" };
  }

  return { detected: false, reason: "" };
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  // API: 健康診断
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

// API: 利用可能なモデル設定を取得
  app.get("/api/models", (req, res) => {
    try {
      const customModels = db.prepare("SELECT * FROM custom_models").all() as any[];
      
      const combined = [...MODELS_CONFIG];
      
      if (customModels.length > 0) {
        combined.push({
          id: "custom",
          name: "Custom (OpenAI-Compatible)",
          models: customModels.map(m => ({
            id: `custom-${m.id}`,
            name: m.display_name,
            provider_type: m.provider_type,
            model_name: m.model_name,
            inputCost1M: m.input_cost_1k * 1000,
            outputCost1M: m.output_cost_1k * 1000,
            customId: m.id
          }))
        });
      }
      
      res.json(combined);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch models" });
    }
  });

  // API: 新しいカスタムモデルを登録
  app.post("/api/models/register", async (req, res) => {
    const { displayName, providerType, baseUrl, apiKey, modelName, inputCost1K, outputCost1K } = req.body;

    if (!displayName || !providerType || !apiKey || !modelName) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    try {
      // 疎通テスト
      const openAICompatibleTypes = ['openai', 'custom', 'xai', 'mistral', 'deepseek', 'perplexity', 'groq'];
      if (openAICompatibleTypes.includes(providerType)) {
        const testBaseUrl = baseUrl || 'https://api.openai.com/v1';
        try {
          const testResponse = await fetch(`${testBaseUrl}/models`, {
            headers: { "Authorization": `Bearer ${apiKey}` }
          });

          if (!testResponse.ok) {
            const errorBody = await testResponse.text();
            console.warn("Connection test failed:", errorBody);
            // Non-blocking but warning
          }
        } catch (e) {
          console.warn("Connection test error:", e);
        }
      }

      const stmt = db.prepare(`
        INSERT INTO custom_models (display_name, provider_type, base_url, api_key, model_name, input_cost_1k, output_cost_1k)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      stmt.run(displayName, providerType, baseUrl || null, apiKey, modelName, inputCost1K || 0, outputCost1K || 0);
      res.status(201).json({ status: "ok" });
    } catch (error: any) {
      console.error("Registration Error:", error);
      res.status(500).json({ error: error.message || "Failed to register model" });
    }
  });

  // API: カスタムモデルの削除
  app.delete("/api/models/:id", (req, res) => {
    try {
      db.prepare("DELETE FROM custom_models WHERE id = ?").run(req.params.id);
      res.json({ status: "ok" });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete model" });
    }
  });

  // API: ストリーミング生成 & 自動保存
  app.post("/api/generate", async (req, res) => {
    const { prompt, provider = "gemini", modelName = "gemini-3-flash-preview", parentId, nodeIndex } = req.body;

    try {
      let llmClient;
      let realModelName = modelName;

      if (provider === "custom") {
        const id = modelName.split("-").pop();
        const customModel = db.prepare("SELECT * FROM custom_models WHERE id = ?").get(id) as any;
        if (!customModel) {
          throw new Error(`Custom model ${modelName} not found in registry.`);
        }
        llmClient = LLMFactory.getCustomClient(customModel.provider_type, customModel.api_key, customModel.base_url);
        realModelName = customModel.model_name;
      } else {
        llmClient = LLMFactory.getClient(provider);
      }

      let contextPrefix = "";
      if (parentId !== undefined && parentId !== null) {
        const parentLog = db.prepare("SELECT output_text, metadata FROM logs WHERE id = ?").get(parentId) as any;
        if (parentLog) {
          let truncatedOutput = parentLog.output_text;
          
          // nodeIndexが指定されている場合、そのステップまでで切り詰める
          if (nodeIndex !== undefined && nodeIndex !== null) {
            try {
              const metadata = JSON.parse(parentLog.metadata);
              const steps = metadata?.parsed?.steps || [];
              if (steps.length > 0 && nodeIndex < steps.length) {
                const targetSteps = steps.slice(0, nodeIndex + 1);
                truncatedOutput = targetSteps.map((s: any) => 
                  `<${s.type}>\n${s.content}\n</${s.type}>`
                ).join("\n");
              }
            } catch (e) {
              console.warn("Failed to parse metadata for truncation, using full text.");
            }
          }

          contextPrefix = `\n\n[PARENT_CONTEXT_SNAPSHOT${nodeIndex !== undefined ? `_UP_TO_NODE_${nodeIndex}` : ''}]:\n${truncatedOutput}\n\n上記の状態から思考を分岐（ブランチ）させ、新しい指示に従ってください。\n\n`;
        }
      }
      
      // 思考プロセスを強制するシステムプロンプト
      const systemInstruction = 
        "あなたは 'AI Thought X-Ray' によって監視されています。 " +
        "全ての回答において、以下のタグを使用して思考プロセスを明示してください：\n" +
        "<thought>: あなたの推論や分析过程\n" +
        "<plan>: これから実行する手順\n" +
        "<action>: 具体的な回答やアウトプット\n" +
        "この形式を厳守してください。";

      const responseStream = llmClient.generateStream(
        contextPrefix + systemInstruction + "\n\n" + prompt,
        realModelName
      );

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Transfer-Encoding', 'chunked');

      let fullText = "";
      let sentinelTriggered = false;
      let finalUsage: any = { input_tokens: 0, output_tokens: 0 };

      for await (const chunk of responseStream) {
        const chunkText = chunk.text;
        
        // ストリームの差分だけを送るように、以前のテキストを除去
        const newPart = chunkText.slice(fullText.length);
        fullText = chunkText;

        // 安全装置: 巨大レスポンスによるメモリ枯渇の防止 (50万文字 = 約1MB)
        if (fullText.length > 500000) {
          console.warn("Response size limit exceeded. Terminating stream.");
          break;
        }

        finalUsage = chunk.usage;

        // センチネル・チェック
        const sentinel = detectInfiniteLoop(fullText);
        if (sentinel.detected) {
          sentinelTriggered = true;
          res.write(`\n\n[SENTINEL_SHIELD_ACTIVE: ${sentinel.reason}]\n`);
          break; // ストリーミングを強制中断
        }

        res.write(newPart);
      }

      if (sentinelTriggered) {
        console.warn("Sentinel: Infinite loop detected. Connection severed.");
      }

      const pricingRaw = getModelPricing(modelName);
      let pricing = pricingRaw;

      // カスタムモデルの場合、DBから価格を取得しなおす
      if (provider === "custom" || !MODELS_CONFIG.some(p => p.models.some(m => m.id === modelName))) {
        const customModel = db.prepare("SELECT input_cost_1k, output_cost_1k FROM custom_models WHERE model_name = ?").get(modelName) as any;
        if (customModel) {
          pricing = {
            in: customModel.input_cost_1k * 1000,
            out: customModel.output_cost_1k * 1000
          };
        }
      }

      const promptTokenCount = finalUsage.input_tokens || 0;
      const candidatesTokenCount = finalUsage.output_tokens || 0;
      const totalTokenCount = promptTokenCount + candidatesTokenCount;
      
      // USD換算 ($ per 1,000,000 tokens)
      const costUsd = (promptTokenCount / 1000000 * pricing.in) + 
                      (candidatesTokenCount / 1000000 * pricing.out);

      // ログの保存
      const logStmt = db.prepare(`
        INSERT INTO logs (parent_id, model_name, input_text, output_text, token_usage, metadata)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const metadata = {
        sentinel: sentinelTriggered ? { status: "TRIGGERED", reason: "Loop Detected" } : { status: "CLEAR" },
        cost_usd: costUsd
      };

      logStmt.run(
        parentId || null,
        modelName,
        prompt,
        sentinelTriggered ? fullText + "\n[TERMINATED BY SENTINEL]" : fullText,
        JSON.stringify({
          prompt_tokens: promptTokenCount,
          candidates_tokens: candidatesTokenCount,
          total_tokens: totalTokenCount,
          cost_usd: costUsd
        }),
        JSON.stringify(metadata)
      );

      res.end();
    } catch (error) {
      console.error("Generation Error:", error);
      if (!res.headersSent) {
        res.status(500).json({ error: "Failed to generate content" });
      } else {
        res.end();
      }
    }
  });

  // API: ログの保存 (インターセプターの代わり)
  app.post("/api/logs", (req, res) => {
    try {
      const { model_name, input_text, output_text, token_usage, metadata } = req.body;

      const stmt = db.prepare(`
        INSERT INTO logs (model_name, input_text, output_text, token_usage, metadata)
        VALUES (?, ?, ?, ?, ?)
      `);

      const info = stmt.run(
        model_name,
        input_text,
        output_text,
        JSON.stringify(token_usage || {}),
        JSON.stringify(metadata || {})
      );

      res.status(201).json({ id: info.lastInsertRowid });
    } catch (error) {
      console.error("Failed to save log:", error);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  // API: ログの取得
  app.get("/api/logs", (req, res) => {
    try {
      const logs = db.prepare("SELECT * FROM logs ORDER BY timestamp DESC").all();
      res.json(logs.map((log: any) => ({
        ...log,
        token_usage: JSON.parse(log.token_usage),
        metadata: JSON.parse(log.metadata)
      })));
    } catch (error) {
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  // API: 全ログの削除
  app.delete("/api/logs", (req, res) => {
    try {
      db.prepare("DELETE FROM logs").run();
      res.json({ status: "ok" });
    } catch (error) {
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  // Viteミドルウェアの設定
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
