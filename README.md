# Logsblox plugins

This repository is the Logsblox plugin collection. It holds the Cursor plugin, the Claude Code plugin, and the OpenClaw plugin.

## logsblox

The [`logsblox`](logsblox/) plugin gives agents access to Logsblox projects and immutable application logs.

Install **Logsblox** from the Cursor marketplace (**Browse MCPs**). It connects to the existing MCP server at `https://mcp.logsblox.com`.

In Claude Code, add this marketplace and install the plugin:

```bash
claude plugin marketplace add logsblox/lbx-plugins
claude plugin install logsblox@logsblox
```

Details are in [logsblox/README.md](logsblox/README.md).

## openclaw

The [`openclaw`](openclaw/) plugin exports OpenClaw agent logs to Logsblox. It wraps the official `@openclaw/diagnostics-otel` exporter.

The ClawHub package name is `logsblox`. Install the scoped package:

```bash
openclaw plugins install @logsblox/logsblox
```

OpenClaw older than `2026.11.5` needs the `clawhub:` prefix. Paste the project API key from [https://app.logsblox.com](https://app.logsblox.com) into `plugins.entries.logsblox.config.apiKey`. Set `plugins.entries.logsblox.config.environment` so exported logs carry the resource attribute `environment.index`. `openclaw agent exec` does not export.

Details are in [openclaw/README.md](openclaw/README.md).
