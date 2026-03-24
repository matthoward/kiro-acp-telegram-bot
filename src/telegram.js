/**
 * Telegram Adapter — connects Telegram Bot API to the ACP client.
 *
 * Responsibilities:
 *   - Receive messages from authorized users
 *   - Forward to Kiro via ACP
 *   - Send responses back, splitting long messages
 *   - Show typing indicator while Kiro processes
 */

const TelegramBot = require("node-telegram-bot-api");

const TELEGRAM_MAX_LENGTH = 4096;

class TelegramAdapter {
  constructor(token, acpClient) {
    this.bot = new TelegramBot(token, { polling: true });
    this.acp = acpClient;
    this.allowedUsers = new Set(
      (process.env.ALLOWED_USERS || "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    );
    this.processing = new Set();
  }

  start() {
    this.bot.on("message", (msg) => this._onMessage(msg));
    console.log("[telegram] Listening for messages...");
  }

  stop() {
    this.bot.stopPolling();
  }

  async _onMessage(msg) {
    const chatId = msg.chat.id;
    const userId = String(msg.from.id);
    const text = msg.text?.trim();

    if (!text) return;

    // Auth check
    if (this.allowedUsers.size > 0 && !this.allowedUsers.has(userId)) {
      await this.bot.sendMessage(chatId, "⛔ Not authorized.");
      return;
    }

    // Prevent concurrent requests per user
    if (this.processing.has(userId)) {
      await this.bot.sendMessage(chatId, "⏳ Still working on your last message...");
      return;
    }

    this.processing.add(userId);
    console.log(`[telegram] IN from ${userId}: ${text.slice(0, 100)}`);

    try {
      // Show typing indicator
      await this.bot.sendChatAction(chatId, "typing");
      const typingInterval = setInterval(
        () => this.bot.sendChatAction(chatId, "typing").catch(() => {}),
        4000
      );

      // Send to Kiro via ACP
      const response = await this.acp.prompt(text);
      clearInterval(typingInterval);

      // Send response, splitting if needed
      await this._sendResponse(chatId, response || "_(no response)_");
      console.log(`[telegram] OUT to ${userId}: ${(response || "").slice(0, 100)}`);
    } catch (err) {
      console.error(`[telegram] Error:`, err.message);
      await this.bot.sendMessage(chatId, `❌ Error: ${err.message}`);
    } finally {
      this.processing.delete(userId);
    }
  }

  async _sendResponse(chatId, text) {
    // Split long messages at paragraph boundaries
    const parts = [];
    let remaining = text;

    while (remaining.length > TELEGRAM_MAX_LENGTH) {
      let splitAt = remaining.lastIndexOf("\n\n", TELEGRAM_MAX_LENGTH);
      if (splitAt === -1) splitAt = remaining.lastIndexOf("\n", TELEGRAM_MAX_LENGTH);
      if (splitAt === -1) splitAt = TELEGRAM_MAX_LENGTH;
      parts.push(remaining.slice(0, splitAt));
      remaining = remaining.slice(splitAt).trimStart();
    }
    parts.push(remaining);

    for (const part of parts) {
      await this.bot.sendMessage(chatId, part, { parse_mode: "Markdown" }).catch(() =>
        this.bot.sendMessage(chatId, part) // Fallback without markdown
      );
    }
  }
}

module.exports = TelegramAdapter;
