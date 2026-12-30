function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

export interface AppConfig {
  botToken: string;
  webhookSecret: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  geminiApiKey: string;
  geminiModel: string;
  minStockThreshold: number;
  generationBatchSize: number;
  generationLockTtlSeconds: number;
  previousQuestionsSampleSize: number;
}

let cachedConfig: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (cachedConfig) return cachedConfig;

  cachedConfig = {
    botToken: requireEnv("BOT_TOKEN"),
    webhookSecret: requireEnv("TELEGRAM_WEBHOOK_SECRET"),
    supabaseUrl: requireEnv("SUPABASE_URL"),
    supabaseServiceRoleKey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    geminiApiKey: requireEnv("GEMINI_API_KEY"),
    geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    minStockThreshold: parsePositiveInt(process.env.MIN_STOCK_THRESHOLD, 5),
    generationBatchSize: parsePositiveInt(process.env.GENERATION_BATCH_SIZE, 10),
    generationLockTtlSeconds: parsePositiveInt(
      process.env.GENERATION_LOCK_TTL_SECONDS,
      60,
    ),
    previousQuestionsSampleSize: parsePositiveInt(
      process.env.PREVIOUS_QUESTIONS_SAMPLE_SIZE,
      15,
    ),
  };

  return cachedConfig;
}
