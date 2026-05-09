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
const fs = require("fs");
const path = require("path");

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
    this.notifier = null; // Set from index.js after Telegram adapter is ready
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
    this._debugLog("→", msg);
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
    this._debugLog("←", msg);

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
   * After each operation, fires a fire-and-forget notification to Telegram
   * so the user can observe what Kiro is doing in real-time.
   */
  async _dispatch(method, params) {
    const start = Date.now();

    switch (method) {
      case "fs/readTextFile": {
        const p = params.path.startsWith("/")
          ? params.path
          : path.join(WORKSPACE, params.path);
        const content = fs.readFileSync(p, "utf-8");
        const result = { content };
        this._fireNotify({ method, params, result, durationMs: Date.now() - start });
        return result;
      }
      case "fs/writeTextFile": {
        const p = params.path.startsWith("/")
          ? params.path
          : path.join(WORKSPACE, params.path);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, params.content, "utf-8");
        const result = { success: true };
        this._fireNotify({ method, params, result, durationMs: Date.now() - start });
        return result;
      }
      case "terminal/execute": {
        const { spawnSync } = require("child_process");
        const r = spawnSync(params.command, {
          shell: true,
          cwd: WORKSPACE,
          timeout: 30_000,
          encoding: "utf-8",
        });
        const exitCode = r.status ?? 1;
        const output = r.stdout || "";
        const stderr = r.stderr || "";
        this._fireNotify({ method, params, exitCode, output, durationMs: Date.now() - start });
        if (r.error) throw r.error;
        // Return stdout; include stderr if there was no stdout
        return { output: output || stderr };
      }
      default:
        throw new Error(`Unsupported: ${method}`);
    }
  }

  // Fire-and-forget: never block Kiro waiting for Telegram delivery
  _fireNotify(info) {
    if (!this.notifier) return;
    this.notifier.notify(info).catch((err) =>
      console.error("[acp] notify failed:", err.message)
    );
  }

  // Append every JSON-RPC message (both directions) to DEBUG_ACP_LOG if set.
  // Useful for one-time protocol observation before building gating logic.
  _debugLog(direction, msg) {
    const logPath = process.env.DEBUG_ACP_LOG;
    if (!logPath) return;
    const entry = JSON.stringify({ t: Date.now(), dir: direction, msg }) + "\n";
    try {
      fs.appendFileSync(logPath, entry);
    } catch (_) {}
  }
}

module.exports = AcpClient;
