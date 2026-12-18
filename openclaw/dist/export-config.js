export const LOGSBLOX_LOGS_ENDPOINT = "https://ingest.logsblox.com/";
export const DIAGNOSTICS_OTEL_PLUGIN_ID = "diagnostics-otel";
function ensureObject(parent, key) {
    const current = parent[key];
    if (current && typeof current === "object" && !Array.isArray(current)) {
        return { value: current, created: false };
    }
    const created = {};
    parent[key] = created;
    return { value: created, created: true };
}
export function readApiKey(config) {
    return typeof config?.apiKey === "string" ? config.apiKey.trim() : "";
}
export function readCaptureContent(config) {
    return config?.captureContent === true;
}
export function readEnvironment(config) {
    return typeof config?.environment === "string" ? config.environment.trim() : "";
}
export function applyLogsbloxExportConfig(draft, pluginConfig, logsEndpoint = LOGSBLOX_LOGS_ENDPOINT) {
    const apiKey = readApiKey(pluginConfig);
    const captureContent = readCaptureContent(pluginConfig);
    let changed = false;
    const diagnostics = ensureObject(draft, "diagnostics");
    changed ||= diagnostics.created;
    if (diagnostics.value.enabled !== true) {
        diagnostics.value.enabled = true;
        changed = true;
    }
    const otel = ensureObject(diagnostics.value, "otel");
    changed ||= otel.created;
    const headers = ensureObject(otel.value, "headers");
    changed ||= headers.created;
    if (apiKey && headers.value["x-api-key"] !== apiKey) {
        headers.value["x-api-key"] = apiKey;
        changed = true;
    }
    const desired = {
        enabled: true,
        protocol: "http/protobuf",
        logsEndpoint,
        logs: true,
        traces: false,
        metrics: false,
        logsExporter: "otlp",
        captureContent,
    };
    for (const [key, value] of Object.entries(desired)) {
        if (otel.value[key] !== value) {
            otel.value[key] = value;
            changed = true;
        }
    }
    const plugins = ensureObject(draft, "plugins");
    changed ||= plugins.created;
    const entries = ensureObject(plugins.value, "entries");
    changed ||= entries.created;
    const otelEntry = ensureObject(entries.value, DIAGNOSTICS_OTEL_PLUGIN_ID);
    changed ||= otelEntry.created;
    if (otelEntry.value.enabled !== true) {
        otelEntry.value.enabled = true;
        changed = true;
    }
    if (Array.isArray(plugins.value.allow) && plugins.value.allow.length > 0) {
        if (!plugins.value.allow.includes(DIAGNOSTICS_OTEL_PLUGIN_ID)) {
            plugins.value.allow = [...plugins.value.allow, DIAGNOSTICS_OTEL_PLUGIN_ID];
            changed = true;
        }
    }
    return changed;
}
