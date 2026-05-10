# Contributing to Kiro ACP Telegram Bot

## Development Setup

```bash
git clone https://github.com/ajitnk-lab/kiro-acp-telegram-bot.git
cd kiro-acp-telegram-bot
npm install
cp .env.example .env
# Edit .env — see Environment Variables section in README
```

## Running Locally

```bash
# Start in foreground (see logs in terminal)
npm start

# Start in background
nohup node src/index.js > bot.log 2>&1 &

# Watch logs
tail -f bot.log
```

## Running on a Remote Server

```bash
# SSH into your server
ssh user@your-server

# Clone and setup
git clone https://github.com/ajitnk-lab/kiro-acp-telegram-bot.git
cd kiro-acp-telegram-bot
npm install
cp .env.example .env
nano .env  # configure

# Ensure kiro-cli is installed and authenticated
kiro-cli --version
kiro-cli login

# Start with process manager (recommended)
# Option 1: systemd
sudo cp kiro-telegram-bot.service /etc/systemd/system/
sudo systemctl enable kiro-telegram-bot
sudo systemctl start kiro-telegram-bot

# Option 2: pm2
npm install -g pm2
pm2 start src/index.js --name kiro-bot
pm2 save
pm2 startup

# Option 3: simple background
nohup node src/index.js > bot.log 2>&1 &
disown
```

## Testing

```bash
# Syntax check
node -c src/acp-client.js && node -c src/telegram.js && node -c src/notifier.js && node -c src/index.js

# Test ACP connection only (no Telegram)
node -e "
const AcpClient = require('./src/acp-client');
(async () => {
  const acp = new AcpClient();
  const sid = await acp.start();
  console.log('Session:', sid);
  const resp = await acp.prompt('Say hello in one sentence');
  console.log('Response:', resp);
  acp.stop();
})();
"

# Test with Telegram (interactive)
npm start
# Then message your bot on Telegram
```

## Project Structure

```
kiro-acp-telegram-bot/
├── src/
│   ├── index.js          # Entry point, env loading, lifecycle
│   ├── acp-client.js     # ACP protocol client (JSON-RPC 2.0/stdio)
│   ├── telegram.js       # Telegram Bot API adapter
│   └── notifier.js       # Fire-and-forget activity feed for tool calls
├── .env.example           # Environment variable template
├── .gitignore
├── package.json
├── LICENSE                # MIT-0
├── README.md              # Full documentation
├── CONTRIBUTING.md        # This file
├── architecture.md        # Mermaid diagram
└── architecture-ascii.md  # ASCII diagram
```

## Adding a New Channel Adapter

1. Create `src/your-channel.js` implementing:
   - `constructor(config, acpClient)` — setup
   - `start()` — begin listening for messages
   - `stop()` — cleanup
   - `_onMessage(msg)` — forward to `this.acp.prompt(text)`, send response back

2. Update `src/index.js` to instantiate your adapter alongside or instead of Telegram.

## Code Style

- No build step — plain Node.js, no TypeScript, no bundler
- CommonJS modules (`require`/`module.exports`)
- JSDoc comments on public methods
- No external dependencies beyond `node-telegram-bot-api`
