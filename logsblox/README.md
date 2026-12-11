# Logsblox

Cursor plugin for [Logsblox](https://logsblox.com). It lists projects and reads immutable application logs through `https://mcp.logsblox.com`. The same directory is the Claude Code plugin.

## Install

Install **Logsblox** from Cursor **Browse MCPs**. Cursor connects to `https://mcp.logsblox.com` and starts sign-in.

In Claude Code, add this marketplace and install the plugin:

```bash
claude plugin marketplace add logsblox/lbx-plugins
claude plugin install logsblox@logsblox
```

## Authentication

Sign in with an existing Logsblox account. Consent is at `https://app.logsblox.com/oauth/consent`.

Create an account at [https://app.logsblox.com/auth?mode=signup](https://app.logsblox.com/auth?mode=signup) if you need one.

## Data

The plugin sends tool calls to `https://mcp.logsblox.com` and fetches project and log results from that server. OAuth dynamic client registration is `POST https://api.logsblox.com/auth/v1/oauth/clients/register`. Discovery uses `https://mcp.logsblox.com/.well-known/oauth-protected-resource` and `https://logsblox.com/.well-known/mcp/server-card.json`. Consent is `https://app.logsblox.com/oauth/consent`. Scopes are `openid`, `profile`, `email`, and `offline_access`. No API keys are stored in the plugin.

## Tools

Call `list_projects` first. Use a returned `project_id` with:

- `project_info`
- `summarize_logs` before `search_logs` (facet filters only)
- `top_log_patterns` on a window of at most one hour
- `search_logs` (requires `start_date` and `end_date`)
- `list_recent_errors`
