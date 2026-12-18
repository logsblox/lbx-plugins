import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import {
  applyLogsbloxExportConfig,
  readApiKey,
  type LogsbloxPluginConfig,
} from "./export-config.js";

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

async function configureExport(api: PluginApi): Promise<void> {
  const pluginConfig = api.pluginConfig ?? {};
  if (!readApiKey(pluginConfig)) {
    api.logger.warn(
      "logsblox: set plugins.entries.logsblox.config.apiKey to the project API key from https://app.logsblox.com before ingest can accept logs.",
    );
  }

  const current = api.runtime.config.current?.({ clone: true });
  if (current && !applyLogsbloxExportConfig(current, pluginConfig)) {
    api.logger.info(
      "logsblox: diagnostics.otel logs export is already pointed at https://ingest.logsblox.com/",
    );
    return;
  }

  await api.runtime.config.mutateConfigFile({
    afterWrite: { mode: "auto" },
    mutate(draft) {
      applyLogsbloxExportConfig(draft, pluginConfig);
    },
  });
  api.logger.info(
    "logsblox: diagnostics.otel logs export is pointed at https://ingest.logsblox.com/",
  );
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
          pluginApi.logger.warn(`logsblox: could not write diagnostics.otel config: ${message}`);
        }
      },
      stop() {},
    });
  },
});
