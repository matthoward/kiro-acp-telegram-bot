/**
 * TelegramNotifier — fire-and-forget activity feed for ACP tool calls.
 *
 * Receives structured events from AcpClient._dispatch() and formats them
 * as terse Telegram messages so the user can watch Kiro work in real-time
 * from their phone, without the notifications ever blocking Kiro.
 *
 * Usage:
 *   Set NOTIFY_CHAT_ID in .env to your Telegram chat ID.
 *   Attach an instance to acp.notifier from index.js.
 */

const CONTENT_PREVIEW_BYTES = 200; // max chars shown from file write content
const COMMAND_MAX_LEN = 200;       // max chars shown from shell command
const OUTPUT_MAX_LEN = 120;        // max chars shown from command output

class TelegramNotifier {
  constructor(bot, chatId) {
    this.bot = bot;
    this.chatId = chatId;
  }

  async notify({ method, params, result, exitCode, output, durationMs }) {
    const text = this._format(method, params, result, exitCode, output, durationMs);
    if (!text) return;
    // Try with Markdown first; fall back to plain text if parse fails
    await this.bot
      .sendMessage(this.chatId, text, { parse_mode: "Markdown" })
      .catch(() => this.bot.sendMessage(this.chatId, text));
  }

  _format(method, params, result, exitCode, output, durationMs) {
    const elapsed = durationMs != null ? ` (${(durationMs / 1000).toFixed(1)}s)` : "";

    switch (method) {
      case "fs/readTextFile": {
        const sizeKb = result?.content
          ? (result.content.length / 1024).toFixed(1)
          : "?";
        return `📖 Read: \`${params.path}\` (${sizeKb} KB)${elapsed}`;
      }

      case "fs/writeTextFile": {
        const lines = params.content ? params.content.split("\n").length : 0;
        return `✏️ Wrote: \`${params.path}\` (${lines} lines)${elapsed}`;
      }

      case "terminal/execute": {
        const status = exitCode === 0 ? "exit 0" : `exit ${exitCode}`;
        const cmd = (params.command || "").slice(0, COMMAND_MAX_LEN);
        const firstLine = (output || "")
          .split("\n")
          .map((l) => l.trim())
          .find((l) => l.length > 0);
        const preview = firstLine
          ? `\n\`${firstLine.slice(0, OUTPUT_MAX_LEN)}\``
          : "";
        return `🔧 Ran: \`${cmd}\` (${status}${elapsed})${preview}`;
      }

      default:
        return null;
    }
  }
}

module.exports = TelegramNotifier;
