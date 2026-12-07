import "dotenv/config";
import { Bot, InlineKeyboard } from "grammy";

const BOT_TOKEN = process.env.BOT_TOKEN;
const WEBAPP_URL = process.env.WEBAPP_URL;

if (!BOT_TOKEN) throw new Error("BOT_TOKEN is not set in .env");
if (!WEBAPP_URL) throw new Error("WEBAPP_URL is not set in .env");

const bot = new Bot(BOT_TOKEN);

bot.command("start", async (ctx) => {
  const keyboard = new InlineKeyboard().webApp("Open GoalFi", WEBAPP_URL);

  await ctx.reply(
    "Welcome to *GoalFi* 🏆\n\nAI-powered sports predictions & trading.\nTap below to open the app.",
    {
      parse_mode: "Markdown",
      reply_markup: keyboard,
    }
  );
});

bot.command("help", async (ctx) => {
  await ctx.reply(
    "Use /start to open the GoalFi mini app."
  );
});

bot.on("message", async (ctx) => {
  const keyboard = new InlineKeyboard().webApp("Open GoalFi", WEBAPP_URL);
  await ctx.reply("Tap below to open GoalFi.", { reply_markup: keyboard });
});

bot.catch((err) => {
  console.error("Bot error:", err);
});

bot.start({
  onStart: (info) => {
    console.log(`Bot @${info.username} is running...`);
  },
});
