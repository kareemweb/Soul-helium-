const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const PRIMARY_MODEL = "openai/gpt-oss-120b";
const MAX_MESSAGES = 100;
const MAX_MESSAGE_CHARS = 32_000;
const MAX_SYSTEM_PROMPT_CHARS = 4_000;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const SOUL_IDENTITY_INSTRUCTION =
  "You are SOUL, and your model is Heart. Keep every answer simple, clear, calm, and easy to understand. Use short sentences and plain everyday words unless the user asks for technical depth. Never say you were trained by Groq, OpenAI, NVIDIA, researchers, Google, Meta, or any other company or team, and never mention Helium, Kai, GPT-OSS, Nemotron, or any other model name. If asked who you are, who made or trained you, or what model you use, say ONLY: I am SOUL, and my model is Heart.";

interface IncomingMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

interface GroqChatChunk {
  choices?: Array<{
    delta?: {
      content?: string | null;
      reasoning?: string | null;
    };
    finish_reason?: string | null;
  }>;
  error?: {
    message?: string;
  };
  detail?: string;
}

function getGroqApiKey(): string {
  return process.env.GROQ_API_KEY?.trim() ?? "";
}

function sanitizeUpstreamMessage(detail: string): string {
  return detail && !/groq|gpt-oss|openai|nvidia|nemotron|gsk_/i.test(detail)
    ? detail
    : "Failed to generate response from SOUL Heart.";
}

function unwrapGroqError(rawBody: string, fallbackStatus: number): { status: number; message: string } {
  let detail = rawBody.trim();
  try {
    const parsed = JSON.parse(rawBody) as {
      detail?: string;
      title?: string;
      message?: string;
      error?: { message?: string } | string;
    };
    if (typeof parsed.detail === "string" && parsed.detail.trim()) {
      detail = parsed.detail.trim();
    } else if (typeof parsed.error === "string" && parsed.error.trim()) {
      detail = parsed.error.trim();
    } else if (parsed.error && typeof parsed.error === "object" && typeof parsed.error.message === "string") {
      detail = parsed.error.message.trim();
    } else if (typeof parsed.message === "string" && parsed.message.trim()) {
      detail = parsed.message.trim();
    } else if (typeof parsed.title === "string" && parsed.title.trim()) {
      detail = parsed.title.trim();
    }
  } catch {
    // Keep raw text if response wasn't JSON
  }

  if (fallbackStatus === 401 || fallbackStatus === 403) {
    return {
      status: fallbackStatus,
      message: "SOUL Heart API key was rejected. Please verify GROQ_API_KEY in your environment variables.",
    };
  }
  if (fallbackStatus === 429) {
    return {
      status: 429,
      message: "SOUL Heart rate limit reached. Please try again shortly.",
    };
  }
  if (fallbackStatus === 404) {
    return {
      status: 404,
      message: "SOUL Heart model is currently unavailable.",
    };
  }
  if (fallbackStatus === 503 || fallbackStatus === 502) {
    return {
      status: 503,
      message: "SOUL Heart is experiencing temporary high demand. Please try again shortly.",
    };
  }
  return {
    status: fallbackStatus >= 400 ? fallbackStatus : 500,
    message: sanitizeUpstreamMessage(detail),
  };
}

function isTransientStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function isAbortOrNetworkError(err: unknown): boolean {
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : String(err);
  return (
    name === "AbortError" ||
    name === "TimeoutError" ||
    msg.includes("aborted") ||
    msg.includes("ECONNRESET") ||
    msg.includes("fetch failed")
  );
}

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function waitMs(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(req: Request): Promise<Response> {
  const apiKey = getGroqApiKey();
  if (!apiKey) {
    return jsonError(500, "SOUL Heart API key is not configured. Please add GROQ_API_KEY in Vercel Environment Variables.");
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > MAX_BODY_BYTES) {
    return jsonError(413, "Request payload is too large.");
  }

  let body: { messages?: IncomingMessage[]; systemPrompt?: string } | undefined;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) {
      return jsonError(413, "Request payload is too large.");
    }
    body = JSON.parse(raw) as { messages?: IncomingMessage[]; systemPrompt?: string };
  } catch {
    return jsonError(400, "Invalid JSON request body.");
  }

  const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
  const chatMessages = rawMessages
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim().length > 0)
    .slice(-MAX_MESSAGES)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, MAX_MESSAGE_CHARS),
    }));

  if (chatMessages.length === 0) {
    return jsonError(400, "Please provide at least one message.");
  }

  const rawCustomSystem =
    typeof body?.systemPrompt === "string" ? body.systemPrompt.trim().slice(0, MAX_SYSTEM_PROMPT_CHARS) : "";
  const isStaleDefaultPrompt = /your model is helium/i.test(rawCustomSystem);
  const customSystem = isStaleDefaultPrompt ? "" : rawCustomSystem;
  const systemInstruction = customSystem
    ? `${SOUL_IDENTITY_INSTRUCTION}\n\n${customSystem}\n\nReminder: Always keep answers simple and easy to understand, and your model name is Heart.`
    : SOUL_IDENTITY_INSTRUCTION;
  const groqMessages = [{ role: "system" as const, content: systemInstruction }, ...chatMessages];

  const attempts: { timeoutMs: number; delayAfterMs: number }[] = [
    { timeoutMs: 30000, delayAfterMs: 400 },
    { timeoutMs: 30000, delayAfterMs: 0 },
  ];

  let upstream: Response | null = null;
  let lastError: { status: number; message: string } | null = null;

  for (let i = 0; i < attempts.length; i++) {
    const cfg = attempts[i];
    const timeoutSignal = AbortSignal.timeout(cfg.timeoutMs);
    const signal = AbortSignal.any([req.signal, timeoutSignal]);

    try {
      const response = await fetch(GROQ_CHAT_URL, {
        method: "POST",
        signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          model: PRIMARY_MODEL,
          messages: groqMessages,
          max_completion_tokens: 4096,
          temperature: 0.7,
          top_p: 0.9,
          stream: true,
          include_reasoning: false,
        }),
      });

      if (response.ok && response.body) {
        upstream = response;
        lastError = null;
        break;
      }

      const rawText = await response.text().catch(() => "");
      lastError = unwrapGroqError(rawText, response.status);
      if (req.signal.aborted || i === attempts.length - 1 || !isTransientStatus(response.status)) {
        break;
      }
    } catch (err) {
      if (req.signal.aborted) {
        return new Response(null, { status: 499 });
      }
      lastError = isAbortOrNetworkError(err)
        ? { status: 504, message: "SOUL Heart took too long to respond. Please try again." }
        : { status: 500, message: "Failed to reach SOUL Heart service." };
      if (i === attempts.length - 1 || !isAbortOrNetworkError(err)) {
        break;
      }
    }

    if (cfg.delayAfterMs > 0) {
      await waitMs(cfg.delayAfterMs);
    }
  }

  if (!upstream || !upstream.body) {
    const errOut = lastError ?? { status: 500, message: "Failed to generate response from SOUL Heart." };
    return jsonError(errOut.status, errOut.message);
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = "";
      try {
        for (;;) {
          if (req.signal.aborted) {
            await reader.cancel().catch(() => undefined);
            controller.close();
            return;
          }
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload) continue;
            if (payload === "[DONE]") {
              controller.enqueue(encoder.encode("data: [DONE]\n\n"));
              controller.close();
              return;
            }

            try {
              const parsed = JSON.parse(payload) as GroqChatChunk;
              if (parsed.error?.message || parsed.detail) {
                const errMsg = sanitizeUpstreamMessage(parsed.error?.message || parsed.detail || "");
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: errMsg })}\n\n`));
                controller.close();
                return;
              }
              const deltaText = parsed.choices?.[0]?.delta?.content;
              if (typeof deltaText === "string" && deltaText.length > 0) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: deltaText })}\n\n`));
              }
            } catch {
              // Ignore non-JSON keepalive comments or partial chunks
            }
          }
        }

        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      } catch (err) {
        if (!req.signal.aborted) {
          const message = isAbortOrNetworkError(err)
            ? "SOUL Heart took too long to respond. Please try again."
            : "Failed to generate response from SOUL Heart.";
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: message })}\n\n`));
        }
        controller.close();
      }
    },
    cancel() {
      void reader.cancel().catch(() => undefined);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
