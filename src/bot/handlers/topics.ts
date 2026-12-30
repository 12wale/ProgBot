import type { Context, Telegraf } from "telegraf";
import {
  getTopicById,
  listActiveTopics,
} from "../../repositories/topic.repository.js";
import { getNextQuestionForTopic } from "../../services/question.service.js";
import {
  GRADE_YEAR_LABELS,
  type GradeYear,
  type Question,
} from "../../types/question.js";
import {
  buildQuestionKeyboard,
  buildTopicsKeyboard,
  buildYearKeyboard,
  expandUuid,
} from "../keyboards/index.js";

const TYPE_LABELS: Record<Question["type"], string> = {
  concept: "مفهوم ومصطلح",
  mcq: "اختيار من متعدد",
  classification: "تصنيف",
  scenario: "موقف تطبيقي",
  output: "توقع الناتج",
  find_error: "اكتشاف الخطأ",
  choose_code: "اختيار الكود الصحيح",
  fill_blank: "إكمال الكود",
  trace: "تتبع المتغيرات",
};

const DIFFICULTY_LABELS: Record<Question["difficulty"], string> = {
  easy: "سهل",
  medium: "متوسط",
  hard: "صعب",
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatQuestionHtml(question: Question): string {
  const typeLabel = TYPE_LABELS[question.type];
  const difficultyLabel = DIFFICULTY_LABELS[question.difficulty];

  const lines = [
    `<b>${escapeHtml(typeLabel)}</b> • المستوى: ${escapeHtml(difficultyLabel)}`,
    "",
    escapeHtml(question.question),
  ];

  if (question.code) {
    lines.push("", `<pre><code>${escapeHtml(question.code)}</code></pre>`);
  }

  return lines.join("\n");
}

async function sendYearSelection(ctx: Context): Promise<void> {
  await ctx.reply("اختر صفك الدراسي:", buildYearKeyboard());
}

async function sendTopicsForYear(
  ctx: Context,
  gradeYear: GradeYear,
): Promise<void> {
  const topics = await listActiveTopics(gradeYear);
  const yearLabel = GRADE_YEAR_LABELS[gradeYear];

  if (topics.length === 0) {
    await ctx.reply(
      `لا توجد دروس متاحة حاليًا لـ${yearLabel}. يرجى المحاولة لاحقًا.`,
      buildYearKeyboard(),
    );
    return;
  }

  await ctx.reply(
    `دروس ${yearLabel} — اختر الوحدة للتدريب:`,
    buildTopicsKeyboard(topics),
  );
}

async function sendTopicQuestion(
  ctx: Context,
  compactTopicId: string,
): Promise<void> {
  const topicId = expandUuid(compactTopicId);
  if (!topicId) {
    await ctx.reply("معرّف الدرس غير صالح.");
    return;
  }

  const [topic, question] = await Promise.all([
    getTopicById(topicId),
    getNextQuestionForTopic(topicId),
  ]);

  if (!question) {
    await ctx.reply(
      "لا تتوفر أسئلة لهذا الدرس حاليًا. يرجى المحاولة بعد قليل أو اختيار درس آخر.",
    );
    return;
  }

  await ctx.reply(formatQuestionHtml(question), {
    parse_mode: "HTML",
    ...buildQuestionKeyboard(question, topic?.grade_year),
  });
}

export function registerTopicHandlers(bot: Telegraf): void {
  bot.command("topics", async (ctx) => {
    await sendYearSelection(ctx);
  });

  bot.action("years", async (ctx) => {
    await ctx.answerCbQuery();
    await sendYearSelection(ctx);
  });

  bot.action("topics", async (ctx) => {
    await ctx.answerCbQuery();
    await sendYearSelection(ctx);
  });

  bot.action(/^yr:([12])$/, async (ctx) => {
    const rawYear = ctx.match[1];
    if (rawYear !== "1" && rawYear !== "2") return;
    const gradeYear: GradeYear = rawYear === "1" ? 1 : 2;
    await ctx.answerCbQuery(GRADE_YEAR_LABELS[gradeYear]);
    await sendTopicsForYear(ctx, gradeYear);
  });

  bot.action(/^top:([0-9a-f]{32})$/i, async (ctx) => {
    await ctx.answerCbQuery("جاري تحميل سؤال...");
    const compactTopicId = ctx.match[1];
    if (!compactTopicId) return;
    await sendTopicQuestion(ctx, compactTopicId);
  });

  bot.action(/^nxt:([0-9a-f]{32})$/i, async (ctx) => {
    await ctx.answerCbQuery("جاري تحميل السؤال التالي...");
    const compactTopicId = ctx.match[1];
    if (!compactTopicId) return;
    await sendTopicQuestion(ctx, compactTopicId);
  });
}
