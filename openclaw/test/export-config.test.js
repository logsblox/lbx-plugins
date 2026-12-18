import assert from "node:assert/strict";
import test from "node:test";
import {
  LOGSBLOX_LOGS_ENDPOINT,
  applyLogsbloxExportConfig,
  readEnvironment,
} from "../dist/export-config.js";

test("writes the Logsblox OTLP logs contract", () => {
  const draft = {};
  const changed = applyLogsbloxExportConfig(draft, {
    apiKey: "lbx_test_key",
    captureContent: false,
  });

  assert.equal(changed, true);
  assert.equal(draft.diagnostics.enabled, true);
  assert.equal(draft.diagnostics.otel.enabled, true);
  assert.equal(draft.diagnostics.otel.protocol, "http/protobuf");
  assert.equal(draft.diagnostics.otel.logsEndpoint, LOGSBLOX_LOGS_ENDPOINT);
  assert.equal(draft.diagnostics.otel.logsEndpoint, "https://ingest.logsblox.com/");
  assert.equal(draft.diagnostics.otel.logs, true);
  assert.equal(draft.diagnostics.otel.traces, false);
  assert.equal(draft.diagnostics.otel.metrics, false);
  assert.equal(draft.diagnostics.otel.logsExporter, "otlp");
  assert.equal(draft.diagnostics.otel.captureContent, false);
  assert.equal(draft.diagnostics.otel.headers["x-api-key"], "lbx_test_key");
  assert.equal(draft.diagnostics.otel.endpoint, undefined);
  assert.equal(draft.plugins.entries["diagnostics-otel"].enabled, true);
});

test("leaves the API key unset when plugin config is empty", () => {
  const draft = {};
  applyLogsbloxExportConfig(draft, { apiKey: "" });
  assert.equal(draft.diagnostics.otel.headers["x-api-key"], undefined);
  assert.equal(draft.diagnostics.otel.captureContent, false);
});

test("is idempotent once the export settings are already applied", () => {
  const draft = {};
  applyLogsbloxExportConfig(draft, { apiKey: "lbx_test_key" });
  const changed = applyLogsbloxExportConfig(draft, { apiKey: "lbx_test_key" });
  assert.equal(changed, false);
});

test("points logsEndpoint at the local index proxy when one is supplied", () => {
  const draft = {};
  applyLogsbloxExportConfig(
    draft,
    { apiKey: "lbx_test_key", environment: "production" },
    "http://127.0.0.1:43189/",
  );
  assert.equal(draft.diagnostics.otel.logsEndpoint, "http://127.0.0.1:43189/");
  assert.equal(draft.diagnostics.otel.headers["x-api-key"], "lbx_test_key");
  assert.equal(draft.diagnostics.otel.headers["environment.index"], undefined);
});

test("reads a trimmed environment config value", () => {
  assert.equal(readEnvironment({ environment: "  staging  " }), "staging");
  assert.equal(readEnvironment({ environment: "" }), "");
  assert.equal(readEnvironment({}), "");
});
