import { Type, type Schema } from "@google/genai";
import { getConfig } from "../lib/config.js";
import { getGeminiClient } from "../lib/gemini.js";
import {
  DIFFICULTY_LEVELS,
  GRADE_YEAR_LABELS,
  QUESTION_TYPES,
  type Question,
  type Topic,
} from "../types/question.js";
import {
  validateAndPrepareBatch,
  type ValidationBatchResult,
} from "./validation.service.js";

const responseSchema: Schema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      type: {
        type: Type.STRING,
        enum: [...QUESTION_TYPES],
      },
      difficulty: {
        type: Type.STRING,
        enum: [...DIFFICULTY_LEVELS],
      },
      question: {
        type: Type.STRING,
      },
      code: {
        type: Type.STRING,
        nullable: true,
      },
      options: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      correct_answer: {
        type: Type.INTEGER,
      },
      explanation: {
        type: Type.STRING,
      },
    },
    required: [
      "type",
      "difficulty",
      "question",
      "options",
      "correct_answer",
      "explanation",
    ],
  },
};

function buildGenerationPrompt(
  topic: Topic,
  batchSize: number,
  previousSamples: Pick<Question, "question" | "code" | "type">[],
): string {
  const previousSummary =
    previousSamples.length > 0
      ? previousSamples
          .map(
            (q, idx) =>
              `${idx + 1}. [${q.type}] ${q.question}${q.code ? ` | Code: ${q.code.replace(/\n/g, " / ")}` : ""}`,
          )
          .join("\n")
      : "لا توجد أسئلة سابقة.";

  const yearLabel = GRADE_YEAR_LABELS[topic.grade_year] ?? "المرحلة الثانوية";

  return [
    `أنت خبير تربوي في إعداد أسئلة مادة «البرمجة والذكاء الاصطناعي وتكنولوجيا المعلومات» لـ${yearLabel}.`,
    `المطلوب: توليد ${batchSize} أسئلة اختيار من متعدد باللغة العربية اعتمادًا حصريًا على محتوى الوحدة/الدرس التالي.`,
    "",
    `عنوان الوحدة/الدرس: ${topic.title}`,
    "المحتوى المعتمد:",
    topic.content,
    "",
    "أنواع الأسئلة المناسبة (اختر منها ما يناسب محتوى الدرس ونوّع بينها):",
    QUESTION_TYPES.join(", "),
    "",
    "مستويات الصعوبة المطلوبة (نوّع بينها):",
    DIFFICULTY_LEVELS.join(", "),
    "",
    "أمثلة من الأسئلة السابقة (يُمنع تكرارها أو تكرار نفس الفكرة):",
    previousSummary,
    "",
    "القواعد الصارمة:",
    "1. التزم بمحتوى الدرس فقط ولا تُدخل معلومات خارجه.",
    "2. لا تخترع تعريفات أو قواعد أو سلوكًا غير صحيح للكود أو المصطلحات.",
    "3. لكل سؤال 4 اختيارات مختلفة مع إجابة صحيحة واحدة فقط.",
    "4. correct_answer هو فهرس يبدأ من صفر (0 إلى 3).",
    "5. اكتب تفسيرًا واضحًا ومختصرًا يشرح سبب صحة الإجابة.",
    "6. إذا كان السؤال نظريًا أو لا يحتوي على كود، اجعل حقل code يساوي null.",
    "7. أعد النتيجة كـ JSON Array فقط مطابق للـ Schema المحدد.",
  ].join("\n");
}

export async function generateQuestionBatch(
  topic: Topic,
  previousSamples: Pick<Question, "question" | "code" | "type" | "fingerprint">[],
  batchSize?: number,
): Promise<ValidationBatchResult> {
  const config = getConfig();
  const ai = getGeminiClient();
  const count = batchSize ?? config.generationBatchSize;

  const prompt = buildGenerationPrompt(topic, count, previousSamples);

  const response = await ai.models.generateContent({
    model: config.geminiModel,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema,
      temperature: 0.7,
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error("Gemini returned an empty response.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("Gemini returned invalid JSON.");
  }

  const existingFingerprints = previousSamples.map((q) => q.fingerprint);
  return validateAndPrepareBatch(parsed, topic.id, existingFingerprints, "v1");
}
