import { readFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

function loadEnvFile() {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = dirname(currentFile);
  const candidatePaths = [
    resolve(process.cwd(), ".env"),
    resolve(currentDir, ".env"),
    resolve(currentDir, "..", ".env"),
  ];

  for (const envPath of candidatePaths) {
    if (!existsSync(envPath)) {
      continue;
    }

    const content = readFileSync(envPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) {
        continue;
      }

      const separatorIndex = line.indexOf("=");
      if (separatorIndex === -1) {
        continue;
      }

      const key = line.slice(0, separatorIndex).trim();
      const value = line.slice(separatorIndex + 1).trim();
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  }
}

loadEnvFile();

const PORT = Number(process.env.PORT || 3001);
const HF_TOKEN = process.env.HF_TOKEN;
const HF_BASE_URL = process.env.HF_BASE_URL || "https://router.huggingface.co/v1";

const modelCatalog = [
  {
    id: "meta-llama/Llama-3.1-8B-Instruct",
    label: "Llama 3.1 8B",
    provider: "Auto",
    description: "Strong general chat model for everyday prompts.",
  },
  {
    id: "Qwen/Qwen2.5-Coder-32B-Instruct:featherless-ai",
    label: "Qwen 2.5 Coder 32B",
    provider: "Featherless",
    description: "Better for coding, debugging, and technical answers.",
  },
  {
    id: "deepseek-ai/DeepSeek-R1:novita",
    label: "DeepSeek R1",
    provider: "Novita",
    description: "Reasoning-focused model for harder tasks.",
  },
  {
    id: "openai/gpt-oss-120b:cerebras",
    label: "gpt-oss-120b",
    provider: "Cerebras",
    description: "Large open model with strong tool-style instruction following.",
  },
];

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(payload));
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }

  if (!chunks.length) {
    return {};
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function handleChat(request, response) {
  if (!HF_TOKEN) {
    sendJson(response, 500, {
      error: "Missing HF_TOKEN. Add it to your .env file before starting the server.",
    });
    return;
  }

  const body = await readBody(request);
  const {
    model = modelCatalog[0].id,
    messages = [],
    systemPrompt = "You are a helpful assistant.",
    temperature = 0.7,
    maxTokens = 700,
  } = body;

  const selectedModel = modelCatalog.find((item) => item.id === model);
  if (!selectedModel) {
    sendJson(response, 400, { error: "Unsupported Hugging Face model selected." });
    return;
  }

  const upstreamMessages = [];

  if (systemPrompt?.trim()) {
    upstreamMessages.push({ role: "system", content: systemPrompt.trim() });
  }

  for (const message of messages) {
    if (!message?.role || typeof message.content !== "string") {
      continue;
    }

    upstreamMessages.push({
      role: message.role,
      content: message.content,
    });
  }

  const upstreamResponse = await fetch(`${HF_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${HF_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: upstreamMessages,
      temperature,
      max_tokens: maxTokens,
      stream: false,
    }),
  });

  const result = await upstreamResponse.json();

  if (!upstreamResponse.ok) {
    sendJson(response, upstreamResponse.status, {
      error: result.error || result.message || "Hugging Face request failed.",
      details: result,
    });
    return;
  }

  sendJson(response, 200, {
    id: result.id || null,
    model,
    outputText: result.choices?.[0]?.message?.content || "",
    usage: result.usage || null,
  });
}

const server = createServer(async (request, response) => {
  if (request.method === "OPTIONS") {
    sendJson(response, 200, { ok: true });
    return;
  }

  if (request.url === "/api/models" && request.method === "GET") {
    sendJson(response, 200, { models: modelCatalog });
    return;
  }

  if (request.url === "/api/chat" && request.method === "POST") {
    try {
      await handleChat(request, response);
    } catch (error) {
      sendJson(response, 500, {
        error: error instanceof Error ? error.message : "Unexpected server error.",
      });
    }
    return;
  }

  sendJson(response, 404, { error: "Not found." });
});

server.listen(PORT, () => {
  console.log(`Hugging Face chat server listening on http://localhost:${PORT}`);
});
