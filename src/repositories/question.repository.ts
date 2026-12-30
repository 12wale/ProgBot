import { getSupabaseClient } from "../lib/supabase.js";
import type { NewQuestionRecord, Question } from "../types/question.js";

export async function countQuestionsByTopic(topicId: string): Promise<number> {
  const supabase = getSupabaseClient();
  const { count, error } = await supabase
    .from("questions")
    .select("id", { count: "exact", head: true })
    .eq("topic_id", topicId);

  if (error) {
    throw new Error(
      `Failed to count questions for topic ${topicId}: ${error.message}`,
    );
  }

  return count ?? 0;
}

export async function getRandomQuestionByTopic(
  topicId: string,
): Promise<Question | null> {
  const supabase = getSupabaseClient();
  const { count, error: countError } = await supabase
    .from("questions")
    .select("id", { count: "exact", head: true })
    .eq("topic_id", topicId);

  if (countError) {
    throw new Error(
      `Failed to count questions for topic ${topicId}: ${countError.message}`,
    );
  }

  if (!count || count === 0) {
    return null;
  }

  const offset = Math.floor(Math.random() * count);
  const { data, error } = await supabase
    .from("questions")
    .select("*")
    .eq("topic_id", topicId)
    .range(offset, offset)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Failed to fetch random question for topic ${topicId}: ${error.message}`,
    );
  }

  return (data as Question | null) ?? null;
}

export async function getQuestionById(
  questionId: string,
): Promise<Question | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("questions")
    .select("*")
    .eq("id", questionId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch question ${questionId}: ${error.message}`);
  }

  return (data as Question | null) ?? null;
}

export async function getRecentQuestionSamples(
  topicId: string,
  limit: number,
): Promise<Pick<Question, "question" | "code" | "type" | "fingerprint">[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("questions")
    .select("question, code, type, fingerprint")
    .eq("topic_id", topicId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(
      `Failed to fetch recent questions for topic ${topicId}: ${error.message}`,
    );
  }

  return (data ?? []) as Pick<
    Question,
    "question" | "code" | "type" | "fingerprint"
  >[];
}

export async function insertQuestionsIgnoreDuplicates(
  records: NewQuestionRecord[],
): Promise<number> {
  if (records.length === 0) return 0;

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("questions")
    .upsert(records, {
      onConflict: "topic_id,fingerprint",
      ignoreDuplicates: true,
    })
    .select("id");

  if (error) {
    throw new Error(`Failed to insert generated questions: ${error.message}`);
  }

  return data?.length ?? 0;
}

export async function acquireGenerationLock(
  topicId: string,
  ttlSeconds: number,
): Promise<string | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("acquire_generation_lock", {
    p_topic_id: topicId,
    p_ttl_seconds: ttlSeconds,
  });

  if (error) {
    throw new Error(
      `Failed to acquire generation lock for topic ${topicId}: ${error.message}`,
    );
  }

  return (data as string | null) ?? null;
}

export async function releaseGenerationLock(
  topicId: string,
  lockToken: string,
): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("release_generation_lock", {
    p_topic_id: topicId,
    p_lock_token: lockToken,
  });

  if (error) {
    console.error(
      `Failed to release generation lock for topic ${topicId}:`,
      error.message,
    );
    return false;
  }

  return Boolean(data);
}
