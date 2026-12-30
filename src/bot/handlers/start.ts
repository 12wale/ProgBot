import type { Telegraf } from "telegraf";
import { buildYearKeyboard } from "../keyboards/index.js";

export function registerStartHandlers(bot: Telegraf): void {
  bot.start(async (ctx) => {
    const intro = [
      "أهلًا بك في بوت تدريبات البرمجة والذكاء الاصطناعي!",
      "",
      "اختر صفك الدراسي للبدء:",
    ].join("\n");

    await ctx.reply(intro, buildYearKeyboard());
  });

  bot.help(async (ctx) => {
    await ctx.reply(
      [
        "طريقة استخدام البوت:",
        "• /start - اختيار الصف الدراسي والبدء",
        "• /topics - اختيار الصف ثم الدروس المتاحة",
        "• /help - عرض هذه المساعدة",
        "",
        "اختر صفك الدراسي، ثم اختر الوحدة أو الدرس، وأجب على الأسئلة من الأزرار.",
        "لا يحفظ البوت أي حسابات أو بيانات شخصية أو درجات.",
      ].join("\n"),
    );
  });
}
