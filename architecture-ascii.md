```
                                    KIRO ACP TELEGRAM BOT — ARCHITECTURE

    ┌─────────────┐         ┌──────────────────────────────────────────┐
    │             │  HTTPS   │            Node.js Bridge                │
    │  📱 Telegram │────────▶│                                          │
    │    User     │         │  ┌──────────────┐  ┌──────────────────┐  │
    │             │◀────────│  │   Telegram    │  │    ACP Client    │  │
    │             │         │  │   Adapter     │─▶│                  │  │
    └─────────────┘         │  │              │  │  JSON-RPC 2.0    │  │
                            │  │  • Auth      │  │  over stdio      │  │
                            │  │  • Typing    │◀─│                  │  │
                            │  │  • Split msgs│  │  • initialize    │  │
                            │  └──────────────┘  │  • session/new   │  │
                            │                    │  • session/prompt │  │
                            │                    └────────┬─────────┘  │
                            └─────────────────────────────┼────────────┘
                                                          │
                                                   stdin/stdout
                                                          │
                                                ┌─────────▼──────────┐
                                                │                    │
                                                │   Kiro CLI Agent   │
                                                │                    │
                                                │  • AI Model        │
                                                │  • Tool execution  │
                                                │  • Session mgmt    │
                                                │                    │
                                          ┌─────┴─────┬──────┴──────┐
                                          │           │             │
                                   ┌──────▼──┐ ┌─────▼────┐ ┌──────▼──────┐
                                   │  MCP    │ │  File    │ │  Terminal   │
                                   │ Servers │ │  System  │ │  Commands   │
                                   │         │ │          │ │             │
                                   │ • Search│ │ • Read   │ │ • git       │
                                   │ • AWS   │ │ • Write  │ │ • npm       │
                                   │ • Custom│ │ • List   │ │ • scripts   │
                                   └─────────┘ └──────────┘ └─────────────┘

    ─────────────────────────────────────────────────────────────────────

    PROTOCOL FLOW:

    Telegram ──▶ Bridge ──▶ Kiro CLI ──▶ AI Model ──▶ Tool Call ──▶ Response
       │                      │                          │
       │    {"jsonrpc":"2.0", │                          │
       │     "method":        │   session/update         │
       │     "session/prompt"}│◀──(agent_message_chunk)──┘
       │                      │
       │◀─── formatted text ──┘
```
