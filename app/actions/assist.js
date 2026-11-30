"use server";

import { chatJSON } from "../../lib/llm";
import { getAuthenticatedUserId } from "../../lib/auth-helpers";
import { str } from "../../lib/validate";
import prisma from "../../lib/prisma";
import { createAssistCache, normalizeAssistWord, validateAssistData } from "../../lib/ai-assist-cache";

const MAX_WORD_LEN = 80;

const cachedAssist = createAssistCache({
  // Resolve lazily so development hot reloads/client generation stay safe.
  table: {
    findUnique: (args) => prisma.aiAssistCache.findUnique(args),
    create: (args) => prisma.aiAssistCache.create(args),
    updateMany: (args) => prisma.aiAssistCache.updateMany(args),
  },
});

export async function assistWord(rawWord) {
  // Server actions are public endpoints — the UI hides this button from
  // guests, but that does not stop a direct POST. Without this check the
  // app's AI quota is spendable by anyone.
  const userId = await getAuthenticatedUserId();
  if (!userId) return { error: "Sign in to use AI Assist." };

  if (typeof rawWord === "string" && rawWord.trim().length > MAX_WORD_LEN) {
    return { error: "Word must be 80 characters or fewer." };
  }
  const word = normalizeAssistWord(str(rawWord, MAX_WORD_LEN));
  if (!word) return { error: "Enter a word first." };

  // Authentication always precedes cache access. Cache hits need no API keys.
  return cachedAssist(word, () => generateWord(word));
}

async function generateWord(word) {
  if (!process.env.GEMINI_API_KEY && !process.env.GROQ_API_KEY) {
    return { result: { error: "AI Assist is temporarily unavailable. Please try again later." } };
  }

  const system = [
    "You are a careful dictionary assistant.",
    "Return ONLY valid JSON.",
    "If the word is misspelled, not a real word, or you are unsure, set status to \"not_found\" and include an error message.",
    "Do not hallucinate meanings.",
  ].join(" ");

  const user = [
    `Word: "${word}"`,
    "Return JSON with keys:",
    "status: \"ok\" or \"not_found\"",
    "word: corrected or normalized word (string)",
    "meaningEn: English meaning (string) upto 3, comma separated, capitalized first letter, and can't be empty",
    "meaningBn: Bangla meaning upto 3 comma separated or empty string",
    "partOfSpeech: one of Noun, Verb, Adjective, Adverb, Pronoun, Preposition, Conjunction, Interjection, or empty string",
    "explanation: brief explanation or empty string",
    "examples: array of 1-2 example sentences or empty array",
    "tags: array of 0-1 short tag to define broad category of the word with capitalized first letters or empty array",
    "error: error message if status is not_found",
  ].join("\n");

  try {
    const { parsed, raw, provider, model } = await chatJSON({ system, user, temperature: 0.2 });

    if (!raw) {
      return { result: { error: "AI service failed. Please try again." } };
    }

    if (!parsed) {
      return { result: { error: "AI response was invalid. Please try again." } };
    }

    if (parsed.status !== "ok") {
      return { result: { error: "No reliable meaning found. Check spelling and try again." } };
    }

    const data = validateAssistData(parsed, word);
    if (!data) return { result: { error: "AI response was invalid or answered a different word. Please try again." } };
    return { result: { success: true, data }, provider, model };
  } catch {
    return { result: { error: "AI request failed. Please try again." } };
  }
}
