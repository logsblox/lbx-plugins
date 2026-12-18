import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import {
  LOGSBLOX_LOGS_ENDPOINT,
  applyLogsbloxExportConfig,
  readApiKey,
  readEnvironment,
  type LogsbloxPluginConfig,
} from "./export-config.js";
import { startOtlpIndexProxy, type OtlpIndexProxy } from "./otlp-proxy.js";

type PluginApi = {
  pluginConfig?: LogsbloxPluginConfig;
  logger: {
    info(message: string): void;
    warn(message: string): void;
  };
  runtime: {
    config: {
      current?(options?: { clone?: boolean }): Record<string, unknown>;
      mutateConfigFile(options: {
        afterWrite: { mode: "auto" };
        mutate(draft: Record<string, unknown>): void;
      }): Promise<unknown>;
    };
  };
  registerService(service: {
    apiVersion: 2;
    id: string;
    start: () => Promise<void> | void;
    stop: () => Promise<void> | void;
  }): void;
};

let activeProxy: OtlpIndexProxy | undefined;

async function stopProxy(): Promise<void> {
  const proxy = activeProxy;
  activeProxy = undefined;
  if (proxy) {
    await proxy.close();
  }
}

async function configureExport(api: PluginApi): Promise<void> {
  const pluginConfig = api.pluginConfig ?? {};
  const apiKey = readApiKey(pluginConfig);
  const environment = readEnvironment(pluginConfig);
  if (!apiKey) {
    api.logger.warn(
      "logsblox: set plugins.entries.logsblox.config.apiKey to the project API key from https://app.logsblox.com before ingest can accept logs.",
    );
  }
  if (!environment) {
    api.logger.warn(
      "logsblox: set plugins.entries.logsblox.config.environment so exported logs carry the Logsblox index attribute environment.index.",
    );
  }

  await stopProxy();

  let logsEndpoint = LOGSBLOX_LOGS_ENDPOINT;
  if (environment) {
    activeProxy = await startOtlpIndexProxy({ environment, apiKey });
    logsEndpoint = activeProxy.url;
    api.logger.info(
      `logsblox: local OTLP proxy will add resource attribute environment.index=${environment} before forwarding to ${LOGSBLOX_LOGS_ENDPOINT}`,
    );
  }

  const current = api.runtime.config.current?.({ clone: true });
  if (current && !applyLogsbloxExportConfig(current, pluginConfig, logsEndpoint)) {
    api.logger.info(`logsblox: diagnostics.otel logs export is already pointed at ${logsEndpoint}`);
    return;
  }

  await api.runtime.config.mutateConfigFile({
    afterWrite: { mode: "auto" },
    mutate(draft) {
      applyLogsbloxExportConfig(draft, pluginConfig, logsEndpoint);
    },
  });
  api.logger.info(`logsblox: diagnostics.otel logs export is pointed at ${logsEndpoint}`);
}

export default definePluginEntry({
  id: "logsblox",
  name: "Logsblox",
  description: "Export OpenClaw agent logs to Logsblox.",
  register(api) {
    const pluginApi = api as unknown as PluginApi;
    pluginApi.registerService({
      apiVersion: 2,
      id: "logsblox",
      async start() {
        try {
          await configureExport(pluginApi);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          pluginApi.logger.warn(`logsblox: could not configure Logsblox export: ${message}`);
          await stopProxy();
        }
      },
      async stop() {
        await stopProxy();
      },
    });
  },
});
