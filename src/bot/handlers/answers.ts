import type { Telegraf } from "telegraf";
import { getTopicById } from "../../repositories/topic.repository.js";
import { checkAnswer } from "../../services/question.service.js";
import { buildPostAnswerKeyboard, expandUuid } from "../keyboards/index.js";
import { escapeHtml } from "./topics.js";

export function registerAnswerHandlers(bot: Telegraf): void {
  bot.action(/^ans:([0-9a-f]{32}):(\d+)$/i, async (ctx) => {
    const compactQuestionId = ctx.match[1];
    const rawIndex = ctx.match[2];

    if (!compactQuestionId || rawIndex === undefined) {
      await ctx.answerCbQuery("بيانات الإجابة غير صالحة.", { show_alert: true });
      return;
    }

    const questionId = expandUuid(compactQuestionId);
    const selectedIndex = Number.parseInt(rawIndex, 10);

    if (!questionId || !Number.isInteger(selectedIndex)) {
      await ctx.answerCbQuery("بيانات الإجابة غير صالحة.", { show_alert: true });
      return;
    }

    const result = await checkAnswer(questionId, selectedIndex);
    if (!result) {
      await ctx.answerCbQuery(
        "هذا السؤال لم يعد متاحًا أو الاختيار غير صالح.",
        { show_alert: true },
      );
      return;
    }

    await ctx.answerCbQuery(result.isCorrect ? "إجابة صحيحة!" : "إجابة خاطئة");

    const lines = result.isCorrect
      ? [
          "✅ <b>إجابة صحيحة!</b>",
          "",
          `<b>اختيارك:</b> ${escapeHtml(result.selectedOptionText)}`,
          "",
          `<b>الشرح:</b> ${escapeHtml(result.question.explanation)}`,
        ]
      : [
          "❌ <b>إجابة خاطئة</b>",
          "",
          `<b>اختيارك:</b> ${escapeHtml(result.selectedOptionText)}`,
          `<b>الإجابة الصحيحة:</b> ${escapeHtml(result.correctOptionText)}`,
          "",
          `<b>الشرح:</b> ${escapeHtml(result.question.explanation)}`,
        ];

    const topic = await getTopicById(result.question.topic_id);

    await ctx.reply(lines.join("\n"), {
      parse_mode: "HTML",
      ...buildPostAnswerKeyboard(result.question.topic_id, topic?.grade_year),
    });
  });
}
