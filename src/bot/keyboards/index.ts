import { Markup } from "telegraf";
import {
  GRADE_YEAR_LABELS,
  type GradeYear,
  type Question,
  type Topic,
} from "../../types/question.js";

export function compactUuid(uuid: string): string {
  return uuid.replace(/-/g, "").toLowerCase();
}

export function expandUuid(compact: string): string | null {
  if (!/^[0-9a-f]{32}$/i.test(compact)) return null;
  const c = compact.toLowerCase();
  return `${c.slice(0, 8)}-${c.slice(8, 12)}-${c.slice(12, 16)}-${c.slice(16, 20)}-${c.slice(20)}`;
}

// Callback data stays well under Telegram's 64-byte limit:
// - years                        = 5 bytes
// - yr:<1|2>                     = 4 bytes
// - top:<32-char uuid>           = 36 bytes
// - nxt:<32-char uuid>           = 36 bytes
// - ans:<32-char uuid>:<index>   = 38 bytes

export function buildYearKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback(GRADE_YEAR_LABELS[1], "yr:1")],
    [Markup.button.callback(GRADE_YEAR_LABELS[2], "yr:2")],
  ]);
}

export function buildTopicsKeyboard(topics: Topic[]) {
  const rows = topics.map((topic) => [
    Markup.button.callback(topic.title, `top:${compactUuid(topic.id)}`),
  ]);
  rows.push([Markup.button.callback("تغيير الصف الدراسي", "years")]);
  return Markup.inlineKeyboard(rows);
}

export function buildQuestionKeyboard(question: Question, gradeYear?: GradeYear) {
  const qCompact = compactUuid(question.id);
  const rows = question.options.map((option, index) => [
    Markup.button.callback(`${option}`, `ans:${qCompact}:${index}`),
  ]);

  const backCallback = gradeYear ? `yr:${gradeYear}` : "years";
  rows.push([Markup.button.callback("العودة للدروس", backCallback)]);
  return Markup.inlineKeyboard(rows);
}

export function buildPostAnswerKeyboard(topicId: string, gradeYear?: GradeYear) {
  const backCallback = gradeYear ? `yr:${gradeYear}` : "years";
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(
        "السؤال التالي ➡️",
        `nxt:${compactUuid(topicId)}`,
      ),
    ],
    [Markup.button.callback("العودة للدروس", backCallback)],
  ]);
}
