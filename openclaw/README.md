# Logsblox for OpenClaw

This plugin exports OpenClaw agent logs to Logsblox. It wraps the official [`@openclaw/diagnostics-otel`](https://docs.openclaw.ai/plugins/reference/diagnostics-otel) exporter. It does not ship a second log client.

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

## API key

Create a project API key in [https://app.logsblox.com](https://app.logsblox.com) project settings. Paste it into OpenClaw config. Leave the value empty in this repository.

```json5
{
  plugins: {
    entries: {
      logsblox: {
        enabled: true,
        config: {
          apiKey: "",
          captureContent: false,
        },
      },
    },
  },
}
```

On enable, the plugin writes `diagnostics.otel` so the official exporter sends logs to Logsblox:

- `diagnostics.otel.logsEndpoint`: `https://ingest.logsblox.com/`
- `diagnostics.otel.protocol`: `http/protobuf`
- `diagnostics.otel.headers.x-api-key`: the project API key from plugin config
- `diagnostics.otel.logs`: `true`
- `diagnostics.otel.traces`: `false`
- `diagnostics.otel.metrics`: `false`
- `diagnostics.otel.captureContent`: `false` unless you set `plugins.entries.logsblox.config.captureContent` to `true`

Do not set the shared `diagnostics.otel.endpoint` for this ingest URL. OpenClaw appends `/v1/logs` to the shared endpoint. Logsblox ingest accepts `POST https://ingest.logsblox.com/`.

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
