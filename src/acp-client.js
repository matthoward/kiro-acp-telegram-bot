/**
 * ACP Client — JSON-RPC 2.0 over stdio to Kiro CLI
 *
 * Implements the Agent Client Protocol (ACP) to communicate with Kiro CLI.
 * Protocol: newline-delimited JSON-RPC 2.0 on stdin/stdout.
 *
 * @see https://kiro.dev/docs/cli/acp/
 * @see https://agentclientprotocol.com
 */

const { spawn } = require("child_process");
const { EventEmitter } = require("events");

const KIRO_CLI = process.env.KIRO_CLI_PATH || "kiro-cli";
const WORKSPACE = process.env.KIRO_WORKSPACE || process.cwd();

class AcpClient extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.sessionId = null;
    this.nextId = 0;
    this.pending = new Map();
    this.buffer = "";
  }

  /**
   * Start the ACP connection to Kiro CLI.
   *
   * Lifecycle:
   *   1. Spawn kiro-cli acp process
   *   2. Send initialize request (exchange capabilities)
   *   3. Create a new session
   *   4. Wait for MCP servers to initialize
   *   5. Ready to accept prompts
   */
  async start() {
    const args = ["acp", "--trust-all-tools"];
    const agent = process.env.KIRO_AGENT;
    if (agent) args.push("--agent", agent);

    this.proc = spawn(KIRO_CLI, args, {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, KIRO_LOG_LEVEL: "error" },
      cwd: WORKSPACE,
    });

    this.proc.stdout.on("data", (chunk) => this._onData(chunk));
    this.proc.stderr.on("data", (chunk) => {
      const msg = chunk.toString().trim();
      if (msg) console.error("[kiro]", msg);
    });
    this.proc.on("exit", (code) => {
      console.error(`[acp] kiro-cli exited (code ${code})`);
      this.emit("exit", code);
    });

    // Step 1: Initialize — exchange capabilities
    const init = await this._request("initialize", {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: true, writeTextFile: true },
        terminal: true,
      },
      clientInfo: { name: "kiro-acp-telegram-bot", version: "1.0.0" },
    });
    console.log(`[acp] Connected: ${init.agentInfo?.name} ${init.agentInfo?.version}`);

    // Step 2: Create session
    const session = await this._request("session/new", {
      cwd: WORKSPACE,
      mcpServers: [],
    });
    this.sessionId = session.sessionId;
    console.log(`[acp] Session: ${this.sessionId}`);

    return this.sessionId;
  }

  /**
   * Send a prompt and collect the full streamed response.
   *
   * ACP streams responses via session/update notifications:
   *   - agent_message_chunk: text fragments
   *   - tool_call: tool invocations (handled by Kiro internally)
   *
   * The prompt response resolves when the agent turn completes.
   */
  prompt(text) {
    return new Promise((resolve, reject) => {
      const chunks = [];

      const onNotification = (_method, params) => {
        const u = params.update;
        if (u?.sessionUpdate === "agent_message_chunk" && u.content?.text) {
          chunks.push(u.content.text);
        }
      };

      this.on("notification", onNotification);

      this._request("session/prompt", {
        sessionId: this.sessionId,
        prompt: [{ type: "text", text }],
      })
        .then(() => {
          this.removeListener("notification", onNotification);
          resolve(chunks.join(""));
        })
        .catch((err) => {
          this.removeListener("notification", onNotification);
          reject(err);
        });
    });
  }

  stop() {
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
    }
  }

  // --- JSON-RPC transport layer ---

  _request(method, params) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout: ${method}`));
      }, 120_000);
      this.pending.set(id, { resolve, reject, timeout });
      this._send({ jsonrpc: "2.0", id, method, params });
    });
  }

  _send(msg) {
    if (!this.proc?.stdin.writable) throw new Error("ACP process not running");
    this.proc.stdin.write(JSON.stringify(msg) + "\n");
  }

  _onData(chunk) {
    this.buffer += chunk.toString();
    let idx;
    while ((idx = this.buffer.indexOf("\n")) !== -1) {
      const line = this.buffer.slice(0, idx).trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (!line) continue;
      try {
        this._handleMessage(JSON.parse(line));
      } catch (_) {}
    }
  }

  _handleMessage(msg) {
    // Response to our request
    if (msg.id !== undefined && this.pending.has(msg.id)) {
      const { resolve, reject, timeout } = this.pending.get(msg.id);
      clearTimeout(timeout);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
      return;
    }
    // Server request (needs response) — e.g., fs/readTextFile
    if (msg.id !== undefined && msg.method) {
      this._handleServerRequest(msg);
      return;
    }
    // Notification (no id)
    if (msg.method) {
      this.emit("notification", msg.method, msg.params || {});
    }
  }

  async _handleServerRequest(msg) {
    try {
      const result = await this._dispatch(msg.method, msg.params || {});
      this._send({ jsonrpc: "2.0", id: msg.id, result });
    } catch (err) {
      this._send({
        jsonrpc: "2.0",
        id: msg.id,
        error: { code: -32000, message: err.message },
      });
    }
  }

  /**
   * Handle requests FROM Kiro (tool execution).
   * Kiro may request file reads, writes, or terminal commands.
   */
  async _dispatch(method, params) {
    const fs = require("fs");
    const path = require("path");

    switch (method) {
      case "fs/readTextFile": {
        const p = params.path.startsWith("/")
          ? params.path
          : path.join(WORKSPACE, params.path);
        return { content: fs.readFileSync(p, "utf-8") };
      }
      case "fs/writeTextFile": {
        const p = params.path.startsWith("/")
          ? params.path
          : path.join(WORKSPACE, params.path);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, params.content, "utf-8");
        return { success: true };
      }
      case "terminal/execute": {
        const { execSync } = require("child_process");
        const out = execSync(params.command, {
          cwd: WORKSPACE,
          timeout: 30_000,
          encoding: "utf-8",
        });
        return { output: out };
      }
      default:
        throw new Error(`Unsupported: ${method}`);
    }
  }
}

module.exports = AcpClient;
