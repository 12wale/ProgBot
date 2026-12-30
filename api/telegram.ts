import { timingSafeEqual } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import type { Update } from "telegraf/types";
import { getConfig } from "../src/lib/config.js";
import { getBot } from "../src/services/telegram.service.js";

function isValidSecretToken(
  receivedHeader: string | string[] | undefined,
  expectedSecret: string,
): boolean {
  if (typeof receivedHeader !== "string") return false;
  const receivedBuf = Buffer.from(receivedHeader, "utf8");
  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  if (receivedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(receivedBuf, expectedBuf);
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ ok: false, error: "Method Not Allowed" });
    return;
  }

  let webhookSecret: string;
  try {
    webhookSecret = getConfig().webhookSecret;
  } catch (error) {
    console.error("Configuration error:", error);
    res.status(500).json({ ok: false, error: "Server misconfiguration" });
    return;
  }

  const secretHeader = req.headers["x-telegram-bot-api-secret-token"];
  if (!isValidSecretToken(secretHeader, webhookSecret)) {
    res.status(401).json({ ok: false, error: "Unauthorized" });
    return;
  }

  const update = req.body as Update | undefined;
  if (!update || typeof update !== "object") {
    res.status(400).json({ ok: false, error: "Invalid update payload" });
    return;
  }

  try {
    const bot = getBot();
    await bot.handleUpdate(update);
    res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Failed to handle Telegram update:", error);
    // Acknowledge to Telegram only on non-retryable app errors if preferred;
    // returning 200 prevents retry storms on broken payloads while logs capture the issue.
    res.status(200).json({ ok: false });
  }
}
