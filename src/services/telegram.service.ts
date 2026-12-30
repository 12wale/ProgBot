import { Telegraf } from "telegraf";
import { registerAnswerHandlers } from "../bot/handlers/answers.js";
import { registerStartHandlers } from "../bot/handlers/start.js";
import { registerTopicHandlers } from "../bot/handlers/topics.js";
import { getConfig } from "../lib/config.js";

let botInstance: Telegraf | null = null;

export function getBot(): Telegraf {
  if (botInstance) return botInstance;

  const { botToken } = getConfig();
  const bot = new Telegraf(botToken);

  bot.catch(async (error, ctx) => {
    console.error("Unhandled Telegram bot error:", error);
    try {
      await ctx.reply(
        "حدث خطأ غير متوقع أثناء معالجة طلبك. يرجى المحاولة مرة أخرى.",
      );
    } catch {
      // Ignore secondary reply failures.
    }
  });

  registerStartHandlers(bot);
  registerTopicHandlers(bot);
  registerAnswerHandlers(bot);

  botInstance = bot;
  return botInstance;
}
