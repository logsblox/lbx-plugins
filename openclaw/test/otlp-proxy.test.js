import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { startOtlpIndexProxy } from "../dist/otlp-proxy.js";
import { readResourceStringAttribute } from "../dist/otlp-logs.js";

function encodeVarint(value) {
  const bytes = [];
  let remaining = value;
  while (remaining > 0x7f) {
    bytes.push((remaining & 0x7f) | 0x80);
    remaining = Math.floor(remaining / 128);
  }
  bytes.push(remaining);
  return Uint8Array.from(bytes);
}

function concat(chunks) {
  return Uint8Array.from(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))));
}

function encodeLen(field, payload) {
  return concat([encodeVarint((field << 3) | 2), encodeVarint(payload.length), payload]);
}

function encodeString(field, value) {
  return encodeLen(field, new TextEncoder().encode(value));
}

function encodeAttribute(key, value) {
  return concat([encodeString(1, key), encodeLen(2, encodeString(1, value))]);
}

function encodeSampleLogs() {
  const resource = encodeLen(1, encodeAttribute("service.name", "openclaw"));
  const logRecord = encodeLen(5, encodeString(1, "hello"));
  const scopeLogs = encodeLen(2, logRecord);
  const resourceLogs = concat([encodeLen(1, resource), scopeLogs]);
  return encodeLen(1, resourceLogs);
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

test("forwards OTLP logs to ingest with environment.index on the resource", async () => {
  const received = [];
  const ingest = createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      received.push({
        apiKey: req.headers["x-api-key"],
        contentType: req.headers["content-type"],
        body: new Uint8Array(Buffer.concat(chunks)),
      });
      res.writeHead(202, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await listen(ingest);
  const ingestAddress = ingest.address();
  const proxy = await startOtlpIndexProxy({
    environment: "production",
    apiKey: "lbx_test_key",
    ingestUrl: `http://127.0.0.1:${ingestAddress.port}/`,
  });

  try {
    const response = await fetch(proxy.url, {
      method: "POST",
      headers: {
        "content-type": "application/x-protobuf",
        "x-api-key": "lbx_test_key",
      },
      body: encodeSampleLogs(),
    });
    assert.equal(response.status, 202);
    assert.equal(received.length, 1);
    assert.equal(received[0].apiKey, "lbx_test_key");
    assert.equal(received[0].contentType, "application/x-protobuf");
    assert.equal(readResourceStringAttribute(received[0].body, "service.name"), "openclaw");
    assert.equal(readResourceStringAttribute(received[0].body, "environment.index"), "production");
  } finally {
    await proxy.close();
    await close(ingest);
  }
});

test("decompresses gzip OTLP payloads before adding environment.index", async () => {
  const received = [];
  const ingest = createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      received.push(new Uint8Array(Buffer.concat(chunks)));
      res.writeHead(202, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await listen(ingest);
  const ingestAddress = ingest.address();
  const proxy = await startOtlpIndexProxy({
    environment: "staging",
    apiKey: "lbx_test_key",
    ingestUrl: `http://127.0.0.1:${ingestAddress.port}/`,
  });

  try {
    const response = await fetch(proxy.url, {
      method: "POST",
      headers: {
        "content-type": "application/x-protobuf",
        "content-encoding": "gzip",
        "x-api-key": "lbx_test_key",
      },
      body: gzipSync(encodeSampleLogs()),
    });
    assert.equal(response.status, 202);
    assert.equal(readResourceStringAttribute(received[0], "environment.index"), "staging");
  } finally {
    await proxy.close();
    await close(ingest);
  }
});

test("rejects a proxy request with the wrong API key", async () => {
  const proxy = await startOtlpIndexProxy({
    environment: "production",
    apiKey: "lbx_test_key",
    ingestUrl: "http://127.0.0.1:9/",
  });
  try {
    const response = await fetch(proxy.url, {
      method: "POST",
      headers: {
        "content-type": "application/x-protobuf",
        "x-api-key": "wrong",
      },
      body: encodeSampleLogs(),
    });
    assert.equal(response.status, 401);
  } finally {
    await proxy.close();
  }
});
