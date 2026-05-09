/**
 * Kiro ACP Telegram Bot — Entry Point
 *
 * Connects Kiro CLI (via ACP) to Telegram, giving you a mobile
 * AI assistant with full access to your workspace, tools, and MCP servers.
 *
 * Usage:
 *   1. Copy .env.example to .env and configure
 *   2. npm install
 *   3. npm start
 *
 * Optional observability:
 *   Set NOTIFY_CHAT_ID to receive a real-time activity feed of every file
 *   read/write and shell command Kiro executes (fire-and-forget, never
 *   blocks Kiro).
 *
 *   Set DEBUG_ACP_LOG to a file path to capture all raw JSON-RPC traffic
 *   in both directions for protocol inspection.
 */

const AcpClient = require("./acp-client");
const TelegramAdapter = require("./telegram");
const TelegramNotifier = require("./notifier");

// Load .env
try {
  const fs = require("fs");
  const envPath = require("path").join(__dirname, "..", ".env");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
      const [key, ...val] = line.split("=");
      if (key && !key.startsWith("#"))
        process.env[key.trim()] = val.join("=").trim();
    }
  }
} catch (_) {}

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
if (!TOKEN) {
  console.error("Missing TELEGRAM_BOT_TOKEN. Copy .env.example to .env");
  process.exit(1);
}

async function main() {
  console.log("🌉 Kiro ACP Telegram Bot starting...");
  console.log(`   Workspace: ${process.env.KIRO_WORKSPACE || process.cwd()}`);

  const acp = new AcpClient();
  await acp.start();
  console.log("✅ Kiro ACP connected");

  const telegram = new TelegramAdapter(TOKEN, acp);
  telegram.start();
  console.log("✅ Telegram bot online\n");

  // Wire up activity notifier if NOTIFY_CHAT_ID is configured.
  // This gives you a real-time feed of every tool call Kiro makes,
  // without blocking Kiro on Telegram delivery.
  const notifyChatId = process.env.NOTIFY_CHAT_ID;
  if (notifyChatId) {
    acp.notifier = new TelegramNotifier(telegram.bot, notifyChatId);
    console.log(`✅ Activity notifications → chat ${notifyChatId}`);
  }

  if (process.env.DEBUG_ACP_LOG) {
    console.log(`🔍 ACP debug log → ${process.env.DEBUG_ACP_LOG}`);
  }

  console.log("🚀 Send a message to your bot on Telegram!\n");

  // Graceful shutdown
  const shutdown = () => {
    console.log("\nShutting down...");
    telegram.stop();
    acp.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  setInterval(() => {}, 60_000); // Keep alive
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
