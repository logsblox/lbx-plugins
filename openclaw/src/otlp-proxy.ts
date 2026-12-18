import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { gunzipSync } from "node:zlib";
import { LOGSBLOX_LOGS_ENDPOINT } from "./export-config.js";
import { injectEnvironmentIndex } from "./otlp-logs.js";

const MAX_REQUEST_BYTES = 10 * 1024 * 1024;
const FORWARD_TIMEOUT_MS = 15_000;

export type OtlpIndexProxy = {
  url: string;
  close: () => Promise<void>;
};

function isGzip(buf: Uint8Array): boolean {
  return buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
}

function readRequestBody(req: IncomingMessage): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_REQUEST_BYTES) {
        reject(Object.assign(new Error("request too large"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body: string, contentType = "application/json"): void {
  res.writeHead(status, { "content-type": contentType });
  res.end(body);
}

async function handleExport(options: {
  req: IncomingMessage;
  res: ServerResponse;
  environment: string;
  apiKey: string;
  ingestUrl: string;
}): Promise<void> {
  const { req, res, environment, apiKey, ingestUrl } = options;
  if (req.method !== "POST") {
    send(res, 405, JSON.stringify({ error: "method not allowed" }));
    return;
  }

  const contentType = String(req.headers["content-type"] ?? "");
  if (!contentType.includes("application/x-protobuf") && !contentType.includes("application/octet-stream")) {
    send(res, 415, JSON.stringify({ error: "Unsupported media type. Use OTLP HTTP protobuf payloads only." }));
    return;
  }

  if (apiKey) {
    const presented = String(req.headers["x-api-key"] ?? "").trim();
    if (presented !== apiKey) {
      send(res, 401, JSON.stringify({ error: "invalid api key" }));
      return;
    }
  }

  let raw: Uint8Array;
  try {
    raw = await readRequestBody(req);
  } catch (error) {
    const status = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 400;
    send(res, status || 400, JSON.stringify({ error: "invalid request body" }));
    return;
  }

  const encoding = String(req.headers["content-encoding"] ?? "");
  let decoded = raw;
  try {
    if (encoding.includes("gzip") || isGzip(raw)) {
      decoded = new Uint8Array(gunzipSync(raw));
    }
  } catch {
    send(res, 400, JSON.stringify({ error: "Invalid gzip payload" }));
    return;
  }

  let mutated: Uint8Array;
  try {
    mutated = injectEnvironmentIndex(decoded, environment);
  } catch {
    send(res, 400, JSON.stringify({ error: "Invalid OTLP protobuf payload" }));
    return;
  }

  const headers: Record<string, string> = {
    "content-type": "application/x-protobuf",
  };
  if (apiKey) {
    headers["x-api-key"] = apiKey;
  } else if (req.headers["x-api-key"]) {
    headers["x-api-key"] = String(req.headers["x-api-key"]);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FORWARD_TIMEOUT_MS);
  try {
    const upstream = await fetch(ingestUrl, {
      method: "POST",
      headers,
      body: mutated,
      signal: controller.signal,
    });
    const responseBody = Buffer.from(await upstream.arrayBuffer());
    const responseType = upstream.headers.get("content-type") ?? "application/json";
    res.writeHead(upstream.status, { "content-type": responseType });
    res.end(responseBody);
  } catch {
    send(res, 502, JSON.stringify({ error: "failed to forward logs to Logsblox ingest" }));
  } finally {
    clearTimeout(timer);
  }
}

export async function startOtlpIndexProxy(options: {
  environment: string;
  apiKey: string;
  ingestUrl?: string;
}): Promise<OtlpIndexProxy> {
  const ingestUrl = options.ingestUrl ?? LOGSBLOX_LOGS_ENDPOINT;
  const server: Server = createServer((req, res) => {
    void handleExport({
      req,
      res,
      environment: options.environment,
      apiKey: options.apiKey,
      ingestUrl,
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("logsblox: OTLP index proxy did not bind a TCP port");
  }

  return {
    url: `http://127.0.0.1:${address.port}/`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
