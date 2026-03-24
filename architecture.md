```mermaid
graph LR
    subgraph Mobile
        A[📱 Telegram User]
    end

    subgraph Bridge["Node.js Bridge"]
        B[Telegram Adapter<br/>• Auth & rate limit<br/>• Typing indicator<br/>• Message splitting]
        C[ACP Client<br/>• JSON-RPC 2.0/stdio<br/>• Request correlation<br/>• Stream assembly]
    end

    subgraph Kiro["Kiro CLI (ACP Agent)"]
        D[Agent Runtime<br/>• AI Model<br/>• Tool execution<br/>• Session management]
    end

    subgraph MCP["MCP Servers"]
        E[🔍 Web Search]
        F[📄 AWS Docs]
        G[🔧 Custom Tools]
    end

    subgraph Workspace
        H[📁 Files]
        I[💻 Terminal]
    end

    A -->|"HTTPS (Bot API)"| B
    B -->|"prompt text"| C
    C -->|"JSON-RPC stdin"| D
    D -->|"JSON-RPC stdout"| C
    C -->|"streamed chunks"| B
    B -->|"HTTPS (Bot API)"| A

    D -->|"MCP stdio"| E
    D -->|"MCP stdio"| F
    D -->|"MCP stdio"| G
    D -->|"fs/readTextFile"| H
    D -->|"terminal/execute"| I

    style A fill:#0088cc,color:#fff,stroke:none
    style B fill:#1e293b,color:#e2e8f0,stroke:#334155
    style C fill:#1e293b,color:#e2e8f0,stroke:#334155
    style D fill:#f59e0b,color:#000,stroke:none
    style E fill:#065f46,color:#6ee7b7,stroke:none
    style F fill:#065f46,color:#6ee7b7,stroke:none
    style G fill:#065f46,color:#6ee7b7,stroke:none
    style H fill:#312e81,color:#a5b4fc,stroke:none
    style I fill:#312e81,color:#a5b4fc,stroke:none
```
