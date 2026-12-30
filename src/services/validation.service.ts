import { createHash } from "node:crypto";
import { z } from "zod";
import {
  DIFFICULTY_LEVELS,
  QUESTION_TYPES,
  type GeneratedQuestionInput,
  type NewQuestionRecord,
} from "../types/question.js";

export const generatedQuestionSchema = z
  .object({
    type: z.enum(QUESTION_TYPES),
    difficulty: z.enum(DIFFICULTY_LEVELS),
    question: z.string().trim().min(5, "Question text is too short"),
    code: z
      .string()
      .nullable()
      .optional()
      .transform((val) => {
        if (val == null) return null;
        const trimmed = val.trimEnd();
        return trimmed.length === 0 ? null : trimmed;
      }),
    options: z
      .array(z.string().trim().min(1, "Option text cannot be empty"))
      .min(2, "At least 2 options are required")
      .max(6, "At most 6 options are allowed"),
    correct_answer: z.number().int().min(0),
    explanation: z.string().trim().min(5, "Explanation is too short"),
  })
  .refine((data) => data.correct_answer < data.options.length, {
    message: "correct_answer must be a valid index within options",
    path: ["correct_answer"],
  })
  .refine(
    (data) => {
      const normalized = data.options.map((opt) => normalizeText(opt));
      return new Set(normalized).size === normalized.length;
    },
    {
      message: "Options must be distinct",
      path: ["options"],
    },
  );

export const generatedBatchSchema = z.array(generatedQuestionSchema);

export function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export function normalizeCode(code: string | null): string {
  if (!code) return "";
  // Preserve line breaks and indentation structure while normalizing CRLF and trailing whitespace.
  return code
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .trim();
}

export function computeQuestionFingerprint(
  item: Pick<GeneratedQuestionInput, "question" | "code" | "options">,
): string {
  const payload = JSON.stringify({
    question: normalizeText(item.question),
    code: normalizeCode(item.code),
    options: item.options.map((opt) => normalizeText(opt)),
  });

  return createHash("sha256").update(payload, "utf8").digest("hex");
}

export interface ValidationBatchResult {
  accepted: NewQuestionRecord[];
  rejectedCount: number;
}

export function validateAndPrepareBatch(
  rawPayload: unknown,
  topicId: string,
  existingFingerprints: Iterable<string> = [],
  sourceVersion: string | null = "v1",
): ValidationBatchResult {
  const candidates = Array.isArray(rawPayload) ? rawPayload : [];
  const seen = new Set<string>(existingFingerprints);
  const accepted: NewQuestionRecord[] = [];
  let rejectedCount = 0;

  for (const candidate of candidates) {
    const parsed = generatedQuestionSchema.safeParse(candidate);
    if (!parsed.success) {
      rejectedCount += 1;
      continue;
    }

    const question = parsed.data;
    const fingerprint = computeQuestionFingerprint(question);

    if (seen.has(fingerprint)) {
      rejectedCount += 1;
      continue;
    }

    seen.add(fingerprint);
    accepted.push({
      ...question,
      topic_id: topicId,
      fingerprint,
      source_version: sourceVersion,
    });
  }

  return { accepted, rejectedCount };
}
