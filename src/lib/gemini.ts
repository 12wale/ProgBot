import { GoogleGenAI } from "@google/genai";
import { getConfig } from "./config.js";

let geminiClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  if (geminiClient) return geminiClient;

  const { geminiApiKey } = getConfig();
  geminiClient = new GoogleGenAI({ apiKey: geminiApiKey });
  return geminiClient;
}
