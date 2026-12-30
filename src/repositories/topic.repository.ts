import { getSupabaseClient } from "../lib/supabase.js";
import type { GradeYear, Topic } from "../types/question.js";

export async function listActiveTopics(gradeYear?: GradeYear): Promise<Topic[]> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from("topics")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  if (gradeYear !== undefined) {
    query = query.eq("grade_year", gradeYear);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to fetch active topics: ${error.message}`);
  }

  return (data ?? []) as Topic[];
}

export async function getTopicById(topicId: string): Promise<Topic | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("topics")
    .select("*")
    .eq("id", topicId)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch topic ${topicId}: ${error.message}`);
  }

  return (data as Topic | null) ?? null;
}
