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

| Variable | Required | Description |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Yes | Token from @BotFather |
| `KIRO_CLI_PATH` | No | Path to kiro-cli binary (default: `kiro-cli`) |
| `KIRO_WORKSPACE` | No | Workspace directory (default: current dir) |
| `ALLOWED_USERS` | No | Comma-separated Telegram user IDs |
| `KIRO_AGENT` | No | Custom agent name from `.kiro/agents/` |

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
