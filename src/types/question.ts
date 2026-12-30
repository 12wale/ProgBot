export const GRADE_YEARS = [1, 2] as const;

export type GradeYear = (typeof GRADE_YEARS)[number];

export const GRADE_YEAR_LABELS: Record<GradeYear, string> = {
  1: "الصف الأول الثانوي",
  2: "الصف الثاني الثانوي",
};

export const QUESTION_TYPES = [
  "concept",
  "mcq",
  "classification",
  "scenario",
  "output",
  "find_error",
  "choose_code",
  "fill_blank",
  "trace",
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export const DIFFICULTY_LEVELS = ["easy", "medium", "hard"] as const;

export type Difficulty = (typeof DIFFICULTY_LEVELS)[number];

export interface Topic {
  id: string;
  title: string;
  slug: string;
  content: string;
  grade_year: GradeYear;
  is_active: boolean;
  created_at: string;
}

export interface Question {
  id: string;
  topic_id: string;
  type: QuestionType;
  difficulty: Difficulty;
  question: string;
  code: string | null;
  options: string[];
  correct_answer: number;
  explanation: string;
  fingerprint: string;
  source_version: string | null;
  created_at: string;
}

export interface GeneratedQuestionInput {
  type: QuestionType;
  difficulty: Difficulty;
  question: string;
  code: string | null;
  options: string[];
  correct_answer: number;
  explanation: string;
}

export interface NewQuestionRecord extends GeneratedQuestionInput {
  topic_id: string;
  fingerprint: string;
  source_version: string | null;
}

export interface AnswerCheckResult {
  question: Question;
  selectedIndex: number;
  isCorrect: boolean;
  correctOptionText: string;
  selectedOptionText: string;
}
