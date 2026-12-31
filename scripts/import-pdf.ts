/**
 * Offline PDF importer for Secondary Year 1 & Year 2 textbooks.
 *
 * Uses Gemini Files API (@google/genai) to read a PDF once, extract approved
 * lesson summaries (`topics.content`) and initial validated MCQ questions,
 * save JSON files for review under `data/extracted/`, and optionally push them
 * straight to Supabase.
 *
 * Usage examples:
 *   # Year 1 (default)
 *   npx tsx --env-file=.env scripts/import-pdf.ts --unit 1
 *
 *   # Year 2 - Part 1 (Chapters 1-4)
 *   npx tsx --env-file=.env scripts/import-pdf.ts --pdf "برمجة 2ث جزء اول.pdf" --units data/sec2-part1-units.json --grade 2 --all
 *
 *   # Year 2 - Part 2 (Chapters 5-7)
 *   npx tsx --env-file=.env scripts/import-pdf.ts --pdf "برمجة 2ث جزء ثاني.pdf" --units data/sec2-part2-units.json --grade 2 --all
 *
 *   # Push a reviewed JSON file to Supabase (no Gemini call)
 *   npx tsx --env-file=.env scripts/import-pdf.ts --from-json data/extracted/sec2-ch01-it-and-society.json
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createPartFromUri, GoogleGenAI, Type, type Schema } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import {
  computeQuestionFingerprint,
  generatedQuestionSchema,
} from "../src/services/validation.service.js";
import {
  DIFFICULTY_LEVELS,
  GRADE_YEAR_LABELS,
  QUESTION_TYPES,
  type GeneratedQuestionInput,
  type GradeYear,
} from "../src/types/question.js";

interface UnitSpec {
  unit: number;
  grade_year?: GradeYear;
  slug: string;
  title: string;
  startPage: number;
  endPage: number;
}

interface ExtractedUnitPayload {
  unit: number;
  grade_year: GradeYear;
  slug: string;
  title: string;
  startPage: number;
  endPage: number;
  content: string;
  source_version: string;
  extracted_at: string;
  questions: Array<GeneratedQuestionInput & { fingerprint: string }>;
  rejected_count: number;
}

const extractionSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    content: {
      type: Type.STRING,
      description:
        "Comprehensive, accurate Arabic summary of all key points, definitions, rules, tables, and formulas in this unit/chapter based strictly on the PDF pages.",
    },
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, enum: [...QUESTION_TYPES] },
          difficulty: { type: Type.STRING, enum: [...DIFFICULTY_LEVELS] },
          question: { type: Type.STRING },
          code: { type: Type.STRING, nullable: true },
          options: { type: Type.ARRAY, items: { type: Type.STRING } },
          correct_answer: { type: Type.INTEGER },
          explanation: { type: Type.STRING },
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
    },
  },
  required: ["content", "questions"],
};

function parseArgs(argv: string[]) {
  const getFlagValue = (flag: string): string | undefined => {
    const idx = argv.indexOf(flag);
    return idx !== -1 ? argv[idx + 1] : undefined;
  };

  const rawGrade = getFlagValue("--grade");
  const gradeYear: GradeYear | undefined =
    rawGrade === "1" ? 1 : rawGrade === "2" ? 2 : undefined;

  return {
    pdfPath: getFlagValue("--pdf") ?? "ICT_Ar_Sec1_T1.pdf",
    unitsFile: getFlagValue("--units") ?? "data/ict-units.json",
    outputDir: getFlagValue("--out") ?? "data/extracted",
    gradeYear,
    sourceVersion: getFlagValue("--version"),
    unitNumber: getFlagValue("--unit")
      ? Number.parseInt(getFlagValue("--unit")!, 10)
      : undefined,
    all: argv.includes("--all"),
    skipExisting: argv.includes("--skip-existing"),
    questionsPerUnit: getFlagValue("--questions")
      ? Number.parseInt(getFlagValue("--questions")!, 10)
      : 10,
    saveDb: argv.includes("--save-db"),
    fromJson: getFlagValue("--from-json"),
  };
}

function loadEnvValue(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v && v.length > 0 ? v : undefined;
}

async function waitForFileActive(
  ai: GoogleGenAI,
  fileName: string,
): Promise<{ uri: string; mimeType: string }> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const file = await ai.files.get({ name: fileName });
    if (file.state === "ACTIVE" && file.uri && file.mimeType) {
      return { uri: file.uri, mimeType: file.mimeType };
    }
    if (file.state === "FAILED") {
      throw new Error(`Gemini file processing failed for ${fileName}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`Timed out waiting for Gemini file ${fileName} to become ACTIVE`);
}

function buildExtractionPrompt(
  unit: UnitSpec,
  gradeYear: GradeYear,
  questionsCount: number,
): string {
  const yearLabel = GRADE_YEAR_LABELS[gradeYear];

  return [
    `أنت خبير تربوي متخصص في مناهج البرمجة والذكاء الاصطناعي وتكنولوجيا المعلومات لـ${yearLabel}.`,
    `اقرأ بدقة صفحات الكتاب (حسب ترقيم ملف PDF) الخاصة بـ «${unit.title}» من الصفحة ${unit.startPage} إلى الصفحة ${unit.endPage} فقط.`,
    "",
    "المطلوب إرجاعه كـ JSON مطابق للـ Schema:",
    "1. الحقل content:",
    "   - اكتب ملخصًا عربيًا شاملًا ودقيقًا لكل النقاط الرئيسية، التعريفات، المصطلحات (مع المصطلح الإنجليزي بين قوسين إن وجد)، المقارنات، القواعد، والأمثلة المهمة في هذه الوحدة/الفصل.",
    "   - التزم حصريًا بما ورد في الكتاب ولا تضف معلومات خارجه.",
    "   - هذا النص سيُستخدم لاحقًا كمرجع معتمد لتوليد أسئلة إضافية.",
    "",
    `2. الحقل questions (عدد ${questionsCount} سؤال اختيار من متعدد):`,
    "   - غطِّ أفكار الوحدة/الفصل المختلفة ونوّع بين مستويات الصعوبة (easy, medium, hard).",
    "   - استفد من أقسام «النقاط الرئيسية» و«تحدى معلوماتك» و«جرب بنفسك» وأسئلة المراجعة إن وجدت في الصفحات المحددة.",
    "   - لكل سؤال 4 اختيارات مختلفة مع إجابة صحيحة واحدة فقط.",
    "   - correct_answer هو فهرس يبدأ من صفر (0 إلى 3).",
    "   - إذا لم يحتوِ السؤال على كود برمجي، اجعل code يساوي null.",
    "   - اكتب تفسيرًا واضحًا ومختصرًا (explanation) يوضح سبب صحة الإجابة اعتمادًا على الكتاب.",
    "",
    `أنواع الأسئلة المسموح بها: ${QUESTION_TYPES.join(", ")}`,
  ].join("\n");
}

async function savePayloadToSupabase(
  payload: ExtractedUnitPayload,
  maxAttempts = 3,
): Promise<void> {
  const supabaseUrl = loadEnvValue("SUPABASE_URL");
  const supabaseKey = loadEnvValue("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when using --save-db or --from-json.",
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const { data: topicRow, error: topicError } = await supabase
        .from("topics")
        .upsert(
          {
            title: payload.title,
            slug: payload.slug,
            content: payload.content,
            grade_year: payload.grade_year ?? 1,
            is_active: true,
          },
          { onConflict: "slug" },
        )
        .select("id")
        .single();

      if (topicError || !topicRow) {
        throw new Error(
          `Failed to upsert topic ${payload.slug}: ${topicError?.message}`,
        );
      }

      const topicId = topicRow.id as string;

      if (payload.questions.length === 0) {
        console.info(`Saved topic "${payload.title}" (no questions to insert).`);
        return;
      }

      const rows = payload.questions.map((q) => ({
        topic_id: topicId,
        type: q.type,
        difficulty: q.difficulty,
        question: q.question,
        code: q.code,
        options: q.options,
        correct_answer: q.correct_answer,
        explanation: q.explanation,
        fingerprint: q.fingerprint,
        source_version: payload.source_version,
      }));

      const { data: insertedRows, error: qError } = await supabase
        .from("questions")
        .upsert(rows, {
          onConflict: "topic_id,fingerprint",
          ignoreDuplicates: true,
        })
        .select("id");

      if (qError) {
        throw new Error(
          `Failed to insert questions for ${payload.slug}: ${qError.message}`,
        );
      }

      console.info(
        `Supabase synced: [${GRADE_YEAR_LABELS[payload.grade_year ?? 1]}] "${payload.title}", inserted=${insertedRows?.length ?? 0}/${rows.length} questions.`,
      );
      return;
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        console.warn(
          `Supabase sync attempt ${attempt}/${maxAttempts} failed for ${payload.slug}, retrying...`,
        );
        await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
      }
    }
  }

  throw lastError;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  // Mode 1: Push an existing reviewed JSON file straight to Supabase
  if (args.fromJson) {
    const raw = await readFile(args.fromJson, "utf8");
    const payload = JSON.parse(raw) as ExtractedUnitPayload;
    await savePayloadToSupabase(payload);
    return;
  }

  // Mode 2: Extract units from PDF using Gemini Files API
  const geminiApiKey = loadEnvValue("GEMINI_API_KEY");
  if (!geminiApiKey) {
    throw new Error("GEMINI_API_KEY environment variable is required.");
  }

  const model = loadEnvValue("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
  const allUnits = JSON.parse(await readFile(args.unitsFile, "utf8")) as UnitSpec[];
  const sourceVersion =
    args.sourceVersion ?? path.basename(args.pdfPath, path.extname(args.pdfPath));

  let targetUnits: UnitSpec[];
  if (args.all) {
    targetUnits = allUnits;
  } else if (args.unitNumber !== undefined && Number.isInteger(args.unitNumber)) {
    const found = allUnits.find((u) => u.unit === args.unitNumber);
    if (!found) {
      throw new Error(`Unit ${args.unitNumber} not found in ${args.unitsFile}`);
    }
    targetUnits = [found];
  } else {
    throw new Error("Specify either --unit <number>, --all, or --from-json <file>.");
  }

  await mkdir(args.outputDir, { recursive: true });

  const ai = new GoogleGenAI({ apiKey: geminiApiKey });
  console.info(`Uploading PDF once to Gemini Files API: ${args.pdfPath}`);
  // Read into a Blob so non-ASCII (e.g. Arabic) filenames never leak into HTTP headers.
  const pdfBytes = await readFile(args.pdfPath);
  const pdfBlob = new Blob([pdfBytes], { type: "application/pdf" });
  const asciiDisplayName =
    sourceVersion.replace(/[^\x20-\x7E]/g, "").trim() || "curriculum-pdf";
  const uploaded = await ai.files.upload({
    file: pdfBlob,
    config: { mimeType: "application/pdf", displayName: asciiDisplayName },
  });

  if (!uploaded.name) {
    throw new Error("Gemini file upload did not return a file name.");
  }

  try {
    const activeFile = await waitForFileActive(ai, uploaded.name);
    const pdfPart = createPartFromUri(activeFile.uri, activeFile.mimeType);

    for (const unit of targetUnits) {
      const gradeYear: GradeYear = args.gradeYear ?? unit.grade_year ?? 1;
      const outPath = path.join(args.outputDir, `${unit.slug}.json`);

      if (args.skipExisting && existsSync(outPath)) {
        console.info(
          `\nSkipping already extracted [${GRADE_YEAR_LABELS[gradeYear]}] Unit ${unit.unit}: ${unit.title}`,
        );
        continue;
      }

      console.info(
        `\nExtracting [${GRADE_YEAR_LABELS[gradeYear]}] Unit ${unit.unit}: ${unit.title} (PDF pages ${unit.startPage}-${unit.endPage})...`,
      );

      let rawText: string | undefined;
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: [
              pdfPart,
              buildExtractionPrompt(unit, gradeYear, args.questionsPerUnit),
            ],
            config: {
              responseMimeType: "application/json",
              responseSchema: extractionSchema,
              temperature: 0.3,
            },
          });
          rawText = response.text?.trim();
          break;
        } catch (error) {
          const status = (error as { status?: number })?.status;
          const isRetryable =
            status === 503 ||
            status === 429 ||
            status === 500 ||
            (error instanceof TypeError && /fetch failed/i.test(error.message));
          if (!isRetryable || attempt === 4) {
            throw error;
          }
          const waitMs = attempt * 10000;
          console.warn(
            `Gemini returned transient error (status=${status ?? "network"}) for unit ${unit.unit}. Retrying in ${waitMs / 1000}s (attempt ${attempt}/4)...`,
          );
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        }
      }
      if (!rawText) {
        throw new Error(`Gemini returned empty output for unit ${unit.unit}.`);
      }

      const parsed = JSON.parse(rawText) as {
        content: string;
        questions: unknown[];
      };

      const seenFingerprints = new Set<string>();
      const validQuestions: Array<GeneratedQuestionInput & { fingerprint: string }> = [];
      let rejectedCount = 0;

      for (const candidate of parsed.questions ?? []) {
        const result = generatedQuestionSchema.safeParse(candidate);
        if (!result.success) {
          rejectedCount += 1;
          continue;
        }
        const fingerprint = computeQuestionFingerprint(result.data);
        if (seenFingerprints.has(fingerprint)) {
          rejectedCount += 1;
          continue;
        }
        seenFingerprints.add(fingerprint);
        validQuestions.push({ ...result.data, fingerprint });
      }

      const payload: ExtractedUnitPayload = {
        unit: unit.unit,
        grade_year: gradeYear,
        slug: unit.slug,
        title: unit.title,
        startPage: unit.startPage,
        endPage: unit.endPage,
        content: parsed.content.trim(),
        source_version: sourceVersion,
        extracted_at: new Date().toISOString(),
        questions: validQuestions,
        rejected_count: rejectedCount,
      };

      await writeFile(outPath, JSON.stringify(payload, null, 2), "utf8");
      console.info(
        `Saved ${outPath} (valid=${validQuestions.length}, rejected=${rejectedCount})`,
      );

      if (args.saveDb) {
        await savePayloadToSupabase(payload);
      }
    }
  } finally {
    await ai.files.delete({ name: uploaded.name }).catch(() => {
      // Ignore cleanup errors.
    });
    console.info("Cleaned up uploaded PDF from Gemini Files API.");
  }
}

main().catch((error) => {
  console.error("Import failed:", error);
  process.exitCode = 1;
});
