import { getConfig } from "../lib/config.js";
import {
  acquireGenerationLock,
  countQuestionsByTopic,
  getQuestionById,
  getRandomQuestionByTopic,
  getRecentQuestionSamples,
  insertQuestionsIgnoreDuplicates,
  releaseGenerationLock,
} from "../repositories/question.repository.js";
import { getTopicById } from "../repositories/topic.repository.js";
import type { AnswerCheckResult, Question } from "../types/question.js";
import { generateQuestionBatch } from "./generation.service.js";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getNextQuestionForTopic(
  topicId: string,
): Promise<Question | null> {
  const config = getConfig();
  const topic = await getTopicById(topicId);
  if (!topic) {
    return null;
  }

  const currentStock = await countQuestionsByTopic(topic.id);

  // Fast path: stock is sufficient — never call Gemini.
  if (currentStock >= config.minStockThreshold) {
    return getRandomQuestionByTopic(topic.id);
  }

  // Stock is low: try to acquire the per-topic generation lock.
  const lockToken = await acquireGenerationLock(
    topic.id,
    config.generationLockTtlSeconds,
  );

  if (!lockToken) {
    // Another invocation is currently generating for this topic.
    // Serve an existing question if available, otherwise wait briefly and retry once.
    const existing = await getRandomQuestionByTopic(topic.id);
    if (existing) {
      return existing;
    }

    await delay(1500);
    return getRandomQuestionByTopic(topic.id);
  }

  try {
    const previousSamples = await getRecentQuestionSamples(
      topic.id,
      config.previousQuestionsSampleSize,
    );

    const { accepted, rejectedCount } = await generateQuestionBatch(
      topic,
      previousSamples,
      config.generationBatchSize,
    );

    if (accepted.length > 0) {
      const inserted = await insertQuestionsIgnoreDuplicates(accepted);
      console.info(
        `Generated batch for topic ${topic.slug}: accepted=${accepted.length}, inserted=${inserted}, rejected=${rejectedCount}`,
      );
    } else {
      console.warn(
        `Generated batch for topic ${topic.slug} produced 0 valid questions (rejected=${rejectedCount}).`,
      );
    }
  } catch (error) {
    // Treat Gemini as a failable service; fall back to whatever is already stored.
    console.error(`Failed to generate questions for topic ${topic.slug}:`, error);
  } finally {
    await releaseGenerationLock(topic.id, lockToken);
  }

  return getRandomQuestionByTopic(topic.id);
}

export async function checkAnswer(
  questionId: string,
  selectedIndex: number,
): Promise<AnswerCheckResult | null> {
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0) {
    return null;
  }

  const question = await getQuestionById(questionId);
  if (!question) {
    return null;
  }

  const selectedOptionText = question.options[selectedIndex];
  const correctOptionText = question.options[question.correct_answer];

  if (selectedOptionText === undefined || correctOptionText === undefined) {
    return null;
  }

  return {
    question,
    selectedIndex,
    isCorrect: selectedIndex === question.correct_answer,
    correctOptionText,
    selectedOptionText,
  };
}
