import assert from "node:assert/strict";
import test from "node:test";
import {
  injectEnvironmentIndex,
  readResourceStringAttribute,
} from "../dist/otlp-logs.js";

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

function encodeSampleLogs({ serviceName = "openclaw", environmentIndex } = {}) {
  const attributes = [encodeAttribute("service.name", serviceName)];
  if (environmentIndex) {
    attributes.push(encodeAttribute("environment.index", environmentIndex));
  }
  const resource = concat(attributes.map((attribute) => encodeLen(1, attribute)));
  const logRecord = encodeLen(5, encodeString(1, "hello"));
  const scopeLogs = encodeLen(2, logRecord);
  const resourceLogs = concat([encodeLen(1, resource), scopeLogs]);
  return encodeLen(1, resourceLogs);
}

test("adds environment.index to a diagnostics-otel resource that only has service.name", () => {
  const original = encodeSampleLogs();
  assert.equal(readResourceStringAttribute(original, "service.name"), "openclaw");
  assert.equal(readResourceStringAttribute(original, "environment.index"), undefined);

  const mutated = injectEnvironmentIndex(original, "production");
  assert.equal(readResourceStringAttribute(mutated, "service.name"), "openclaw");
  assert.equal(readResourceStringAttribute(mutated, "environment.index"), "production");
});

test("replaces an existing environment.index resource attribute", () => {
  const original = encodeSampleLogs({ environmentIndex: "dev" });
  const mutated = injectEnvironmentIndex(original, "production");
  assert.equal(readResourceStringAttribute(mutated, "environment.index"), "production");
});

test("leaves the payload unchanged when environment is blank", () => {
  const original = encodeSampleLogs();
  const mutated = injectEnvironmentIndex(original, "  ");
  assert.deepEqual(mutated, original);
});
