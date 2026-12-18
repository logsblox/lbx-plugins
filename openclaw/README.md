# Logsblox for OpenClaw

This plugin exports OpenClaw agent logs to Logsblox. It wraps the official [`@openclaw/diagnostics-otel`](https://docs.openclaw.ai/plugins/reference/diagnostics-otel) exporter.

`@openclaw/diagnostics-otel` 2026.12.14 builds log resources with `service.name` only. It cannot attach the Logsblox index attribute `environment.index`. When `plugins.entries.logsblox.config.environment` is set, this plugin starts a localhost OTLP proxy, points `diagnostics.otel.logsEndpoint` at that proxy, writes `environment.index` onto each exported resource, and forwards the protobuf payload to `https://ingest.logsblox.com/` with the `x-api-key` header.

The ClawHub package name is `logsblox`. The scoped install name is `@logsblox/logsblox`.

## Install

Install the official OpenTelemetry exporter, then this plugin.

OpenClaw `2026.11.5` and later:

```bash
openclaw plugins install @openclaw/diagnostics-otel
openclaw plugins install @logsblox/logsblox
openclaw plugins enable diagnostics-otel
openclaw plugins enable logsblox
```

OpenClaw older than `2026.11.5` needs the `clawhub:` prefix:

```bash
openclaw plugins install clawhub:@openclaw/diagnostics-otel
openclaw plugins install clawhub:@logsblox/logsblox
openclaw plugins enable diagnostics-otel
openclaw plugins enable logsblox
```

To install this folder from a checkout:

```bash
openclaw plugins install ./openclaw
openclaw plugins enable logsblox
```

## API key and environment

Create a project API key in [https://app.logsblox.com](https://app.logsblox.com) project settings. Paste it into OpenClaw config. Leave the value empty in this repository.

Set `environment` to the Logsblox index you want on the Logs tab, for example `production`. Ingest stores that value from the OTLP resource attribute `environment.index`.

```json5
{
  plugins: {
    entries: {
      logsblox: {
        enabled: true,
        config: {
          apiKey: "",
          environment: "production",
          captureContent: false,
        },
      },
    },
  },
}
```

On enable, the plugin writes `diagnostics.otel` so the official exporter sends logs to Logsblox:

- `diagnostics.otel.logsEndpoint`: `https://ingest.logsblox.com/`, or the localhost proxy URL when `environment` is set
- `diagnostics.otel.protocol`: `http/protobuf`
- `diagnostics.otel.headers.x-api-key`: the project API key from plugin config
- `diagnostics.otel.logs`: `true`
- `diagnostics.otel.traces`: `false`
- `diagnostics.otel.metrics`: `false`
- `diagnostics.otel.captureContent`: `false` unless you set `plugins.entries.logsblox.config.captureContent` to `true`

Do not set the shared `diagnostics.otel.endpoint` for this ingest URL. OpenClaw appends `/v1/logs` to the shared endpoint. Logsblox ingest accepts `POST https://ingest.logsblox.com/`.

Do not set `diagnostics.otel.serviceName`, `OTEL_SERVICE_NAME`, `OTEL_RESOURCE_ATTRIBUTES`, or an extra header and expect that to become the Logsblox index. `service.name` is stored as the log source.

## What exports

The Gateway exports runs it executes, including `openclaw agent` turns dispatched to it. `openclaw agent --local` exports from the CLI process.

`openclaw agent exec` does not start this exporter, so those runs do not export logs.

## Develop

```bash
cd openclaw
npm install
npm run build
npm test
```

## Publish

Topics are a publish flag. Build first, then publish:

```bash
clawhub package publish ./openclaw --owner logsblox --topics "observability"
```
