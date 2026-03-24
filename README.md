# Kiro ACP Telegram Bot

> Take your AI coding assistant from the terminal to your phone.

Connect [Kiro CLI](https://kiro.dev/cli/) to Telegram using the [Agent Client Protocol (ACP)](https://agentclientprotocol.com), giving you a mobile AI assistant with full access to your workspace, tools, and MCP servers.

## Architecture

```
┌──────────────┐     ┌──────────────────────────────────────────────────┐
│              │     │              Node.js Bridge                      │
│   Telegram   │     │                                                  │
│    User      │────▶│  ┌─────────────┐    ┌────────────────────────┐  │
│   (Mobile)   │     │  │  Telegram    │    │     ACP Client         │  │
│              │◀────│  │  Adapter     │───▶│  (JSON-RPC 2.0/stdio)  │  │
│              │     │  │             │    │                        │  │
└──────────────┘     │  │  • Auth     │    │  • initialize          │  │
                     │  │  • Typing   │    │  • session/new         │  │
                     │  │  • Split    │    │  • session/prompt      │  │
                     │  └─────────────┘    │  • fs/readTextFile     │  │
                     │                     │  • terminal/execute    │  │
                     │                     └───────────┬────────────┘  │
                     └─────────────────────────────────┼───────────────┘
                                                       │ stdin/stdout
                                              ┌────────▼────────┐
                                              │    Kiro CLI      │
                                              │   (ACP Agent)    │
                                              │                  │
                                              │  • AI Model      │
                                              │  • Built-in tools│
                                              │  • File system   │
                                              │  • Terminal       │
                                              └────────┬─────────┘
                                                       │
                                              ┌────────▼─────────┐
                                              │   MCP Servers     │
                                              │                   │
                                              │  • Web search     │
                                              │  • AWS docs       │
                                              │  • Custom tools   │
                                              └───────────────────┘
```

## How It Works

1. **Bridge spawns Kiro CLI** as a child process using `kiro-cli acp`
2. **ACP handshake** — JSON-RPC `initialize` exchanges capabilities
3. **Session created** — `session/new` sets the workspace and loads MCP servers
4. **Telegram message arrives** → forwarded as `session/prompt` to Kiro
5. **Kiro streams response** via `session/update` notifications (agent_message_chunk)
6. **Kiro uses tools** — file reads, terminal commands, MCP tools — all handled internally
7. **Response sent back** to Telegram, split if >4096 chars

## Quick Start

### Prerequisites

- [Kiro CLI](https://kiro.dev/docs/cli/installation/) installed and authenticated (`kiro-cli login`)
- Node.js 18+
- A Telegram bot token from [@BotFather](https://t.me/BotFather)

### Setup

```bash
git clone https://github.com/your-username/kiro-acp-telegram-bot.git
cd kiro-acp-telegram-bot
npm install
cp .env.example .env
# Edit .env with your token and settings
npm start
```

### Configuration

| Variable | Required | Default | Description |
|---|---|---|---|
| `TELEGRAM_BOT_TOKEN` | **Yes** | — | Token from [@BotFather](https://t.me/BotFather) |
| `KIRO_CLI_PATH` | No | `kiro-cli` | Full path to kiro-cli binary. Find with `which kiro-cli` |
| `KIRO_WORKSPACE` | No | Current directory | Workspace directory Kiro operates in |
| `ALLOWED_USERS` | No | _(all users)_ | Comma-separated Telegram user IDs. Get yours from [@userinfobot](https://t.me/userinfobot) |
| `KIRO_AGENT` | No | _(default agent)_ | Custom agent name from `.kiro/agents/` |

> **Finding your Telegram user ID:** Message [@userinfobot](https://t.me/userinfobot) on Telegram. It replies with your numeric ID.

> **Finding kiro-cli path:** Run `which kiro-cli` in your terminal. Common paths: `~/.local/bin/kiro-cli` (Linux), `/usr/local/bin/kiro-cli` (macOS).

### Using a Custom Agent

Create a custom agent config at `.kiro/agents/my-agent.json`:

```json
{
  "name": "my-agent",
  "description": "My mobile assistant",
  "prompt": "You are a helpful assistant. Keep responses concise for mobile.",
  "tools": ["*"],
  "mcpServers": {
    "web-search": {
      "command": "npx",
      "args": ["-y", "duckduckgo-mcp-server"]
    }
  }
}
```

Then set `KIRO_AGENT=my-agent` in your `.env`.

## ACP Protocol Reference

The bridge implements these ACP methods:

### Client → Agent (requests we send)

| Method | Purpose |
|---|---|
| `initialize` | Exchange capabilities, verify connection |
| `session/new` | Create a chat session with workspace context |
| `session/prompt` | Send user message, receive streamed response |

### Agent → Client (requests Kiro sends)

| Method | Purpose |
|---|---|
| `fs/readTextFile` | Read a file from the workspace |
| `fs/writeTextFile` | Write/create a file |
| `terminal/execute` | Run a shell command |

### Notifications (events we listen for)

| Method | Purpose |
|---|---|
| `session/update` | Streamed response chunks, tool calls |
| `_kiro.dev/mcp/server_initialized` | MCP server ready |
| `_kiro.dev/commands/available` | Slash commands available |

## Patterns Used

- **Adapter Pattern** — Telegram adapter is decoupled from ACP client. Swap in Slack, Discord, or WhatsApp by implementing a new adapter.
- **JSON-RPC 2.0 over stdio** — Standard protocol, same as LSP. Request/response with correlation IDs.
- **Streaming via notifications** — Agent streams chunks as they're generated. No polling.
- **Capability negotiation** — Client and agent exchange what they support during `initialize`.

## Extending

### Add a new channel (e.g., Slack)

```javascript
// src/slack.js — same interface as telegram.js
class SlackAdapter {
  constructor(token, acpClient) { /* ... */ }
  start() { /* listen for Slack events */ }
  async _onMessage(event) {
    const response = await this.acp.prompt(event.text);
    // send response back to Slack
  }
}
```

### Add MCP servers

Configure in your agent JSON or `~/.kiro/settings/mcp.json`:

```json
{
  "mcpServers": {
    "aws-docs": {
      "command": "uvx",
      "args": ["awslabs.aws-documentation-mcp-server@latest"]
    }
  }
}
```

Your bot now has access to AWS documentation search.

## Limitations

- One session per bot instance (no multi-user sessions yet)
- Kiro CLI must be authenticated on the host machine
- MCP servers run on the host, not in the cloud
- Telegram's 4096 char limit requires message splitting

## FAQ

**Q: The bot starts but Kiro never responds.**
A: Check that `kiro-cli` is authenticated. Run `kiro-cli chat` in your terminal first — if that works, the bot will too. Also verify `KIRO_CLI_PATH` points to the correct binary.

**Q: I get "Timeout: session/new".**
A: This usually means Kiro CLI can't create a session. Check: (1) you're logged in (`kiro-cli login`), (2) the workspace path exists, (3) no other ACP process is stuck — `pkill -f "kiro-cli acp"` and retry.

**Q: MCP tools aren't working (e.g., web search).**
A: MCP servers are configured in your agent JSON or `~/.kiro/settings/mcp.json`. The bot uses whatever MCP servers Kiro CLI has access to. Run `kiro-cli chat` and type `/mcp` to verify which servers are loaded.

**Q: Can multiple people use the same bot?**
A: Currently one ACP session is shared across all users. Set `ALLOWED_USERS` to restrict access. Multi-user session isolation is on the roadmap.

**Q: How do I run this on a server 24/7?**
A: See [CONTRIBUTING.md](CONTRIBUTING.md) for systemd and pm2 deployment guides. A `kiro-telegram-bot.service` file is included.

**Q: Can I use this with a custom agent?**
A: Yes. Create `.kiro/agents/my-agent.json` in your workspace, then set `KIRO_AGENT=my-agent` in `.env`. See the "Using a Custom Agent" section above.

**Q: Does this work with remote MCP servers (HTTP/SSE)?**
A: Kiro CLI supports remote MCP servers with OAuth. Configure them in your `mcp.json` — the bot inherits whatever Kiro has access to.

**Q: Telegram says "⛔ Not authorized".**
A: Your Telegram user ID isn't in `ALLOWED_USERS`. Message [@userinfobot](https://t.me/userinfobot) to get your ID, then add it to `.env`.

## Improvement Ideas

Want to contribute? Here are concrete improvements, ordered by impact:

### High Impact
- [ ] **Auto-restart on crash** — Detect ACP process exit, restart with exponential backoff (1s, 2s, 4s, max 30s), notify user
- [ ] **Typing indicator throughout** — Keep sending `typing` action during long tool chains, not just at the start
- [ ] **Webhook mode** — Replace polling with Telegram webhooks for serverless deployment (Lambda + API Gateway)

### Medium Impact
- [ ] **Multi-user sessions** — Separate ACP session per Telegram user ID, with session pool management
- [ ] **Slash command passthrough** — Forward `/mcp`, `/agent`, `/context`, `/compact` to Kiro's `_kiro.dev/commands/execute` ACP extension
- [ ] **Message queue** — Queue messages per user instead of rejecting concurrent requests
- [ ] **Session persistence** — Save/restore session ID across bot restarts using `session/load`

### Nice to Have
- [ ] **Voice messages** — Receive Telegram voice notes → speech-to-text → prompt → response
- [ ] **Image support** — Forward photos to Kiro (ACP supports `image` content type)
- [ ] **Slack adapter** — Second channel using the same ACP client
- [ ] **Docker deployment** — Dockerfile with kiro-cli pre-installed
- [ ] **Health check endpoint** — Simple HTTP server for monitoring (uptime, session status, last message time)

## What's Next

- [ ] Multi-user session management
- [ ] Slash command passthrough (`/mcp`, `/agent`, `/context`)
- [ ] Voice message support (speech-to-text → prompt)
- [ ] Webhook mode for serverless deployment (Lambda + API Gateway)
- [ ] Session persistence across restarts

## Contributing

Contributions welcome! Please open an issue first to discuss what you'd like to change.

## License

MIT-0 — See [LICENSE](LICENSE)

## Resources

- [Kiro CLI Documentation](https://kiro.dev/docs/cli/)
- [ACP Specification](https://agentclientprotocol.com)
- [Kiro ACP Integration Guide](https://kiro.dev/docs/cli/acp/)
- [MCP Configuration](https://kiro.dev/docs/cli/mcp/)
- [Kiro Custom Agents](https://kiro.dev/docs/cli/custom-agents/)
