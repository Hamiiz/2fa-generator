import "dotenv/config"
import express from "express";
import TelegramBot from "node-telegram-bot-api";
import speakeasy from "speakeasy";
import CryptoJS from "crypto-js";

import fs from "fs";

const app = express();
app.use(express.json());

// --- Env variables ---
const BOT_TOKEN = process.env.TELEGRAM_TOKEN;
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;
const WEBHOOK_URL = process.env.WEBHOOK_URL;
const PORT = process.env.PORT || 8080;
const STORE_FILE = "store.json";

// --- Load / save encrypted store ---
function loadStore() {
  if (!fs.existsSync(STORE_FILE)) return {};
  try {
    const data = fs.readFileSync(STORE_FILE, "utf8");
    return JSON.parse(data);
  } catch (err) {
    console.error("Failed to load store:", err);
    return {};
  }
}
function saveStore(store) {
  fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2));
}

// --- Encrypt/decrypt ---
function encrypt(text) {
  return CryptoJS.AES.encrypt(text, ENCRYPTION_KEY).toString();
}
function decrypt(ciphertext) {
  try {
    const bytes = CryptoJS.AES.decrypt(ciphertext, ENCRYPTION_KEY);
    return bytes.toString(CryptoJS.enc.Utf8);
  } catch {
    return null;
  }
}

// --- Initialize bot ---
const bot = new TelegramBot(BOT_TOKEN);
await bot.setWebHook(`${WEBHOOK_URL}`);

// --- Commands ---
bot.onText(/^\/start/, async (msg) => {
  await bot.sendMessage(
    msg.chat.id,
    `Welcome to your private 2FA Bot!\n\nCommands:
    /setkey <name> <base32secret>
    /code <name>
    /list
    /delkey <name>`
  );
});

bot.onText(/^\/setkey (.+) (.+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const name = match[1];
  const secret = match[2];
  const store = loadStore();
  store[name] = encrypt(secret);
  saveStore(store);
  await bot.sendMessage(chatId, `✅ Saved key "${name}"`);
});

bot.onText(/^\/code (.+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const name = match[1];
  const store = loadStore();
  const encSecret = store[name];
  if (!encSecret) {
    await bot.sendMessage(chatId, `❌ No key found for "${name}"`);
    return;
  }
  const secret = decrypt(encSecret);
  const token = speakeasy.totp({ secret, encoding: "base32" });
  await bot.sendMessage(chatId, `🔐 Code for *${name}*: \`${token}\``, {
    parse_mode: "Markdown",
  });
});

bot.onText(/^\/list/, async (msg) => {
  const store = loadStore();
  const names = Object.keys(store);
  await bot.sendMessage(
    msg.chat.id,
    names.length ? `Stored keys:\n${names.join("\n")}` : "No keys stored."
  );
});

bot.onText(/^\/delkey (.+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const name = match[1];
  const store = loadStore();
  if (!store[name]) {
    await bot.sendMessage(chatId, `❌ Key "${name}" not found.`);
    return;
  }
  delete store[name];
  saveStore(store);
  await bot.sendMessage(chatId, `🗑️ Deleted key "${name}"`);
});

// --- Express routes ---
app.get("/health", (_, res) => res.json({ ok: true }));

// Telegram will POST updates here
app.post("/webhook", (req, res) => {
  bot.processUpdate(req.body);
  res.sendStatus(200);
});

app.listen(PORT, () => {
  console.log(`Bot running on port ${PORT}`);
});
