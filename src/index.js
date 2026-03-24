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
 */

const AcpClient = require("./acp-client");
const TelegramAdapter = require("./telegram");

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
