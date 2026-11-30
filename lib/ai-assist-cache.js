import { randomUUID } from "node:crypto";
import { WORD_LIMITS } from "./validate.js";

// Increment when the prompt or output contract changes. User edits never enter
// this cache; only validated provider responses are shared between accounts.
export const ASSIST_VERSION = 1;
const TTL_MS = 90 * 24 * 60 * 60 * 1000;
const LEASE_MS = 60_000;
const WAIT_MS = 20_000;
const PARTS = ["Noun", "Verb", "Adjective", "Adverb", "Pronoun", "Preposition", "Conjunction", "Interjection"];

export function normalizeAssistWord(value) {
  return value.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
}

export function validateAssistData(input, word) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const limits = { word: 80, meaningEn: WORD_LIMITS.meaningEn, meaningBn: WORD_LIMITS.meaningBn, explanation: WORD_LIMITS.explanation, partOfSpeech: WORD_LIMITS.partOfSpeech };
  const data = {};
  for (const [field, max] of Object.entries(limits)) {
    const value = input[field];
    if (value !== undefined && typeof value !== "string") return null;
    data[field] = (value || "").trim();
    if (data[field].length > max) return null;
  }
  if (!data.word || !data.meaningEn || normalizeAssistWord(data.word) !== normalizeAssistWord(word)) return null;
  if (data.partOfSpeech) {
    const part = PARTS.find((p) => p.toLowerCase() === data.partOfSpeech.toLowerCase());
    if (!part) return null;
    data.partOfSpeech = part;
  }
  for (const [field, maxItems, maxLength] of [["examples", 3, WORD_LIMITS.example], ["tags", 5, WORD_LIMITS.tag]]) {
    const values = input[field] ?? [];
    if (!Array.isArray(values) || values.length > maxItems || values.some((v) => typeof v !== "string" || v.trim().length > maxLength)) return null;
    data[field] = values.map((v) => v.trim()).filter(Boolean);
  }
  return data;
}

// A database lease, rather than a process-local Map, coordinates independent
// serverless instances. Conditional writes prevent an expired owner overwriting
// a newer generation. Dependencies are injected for concurrency/failure tests.
export function createAssistCache({ table, now = Date.now, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), log = console.warn }) {
  return async function cachedAssist(word, generate) {
    const normalizedWord = normalizeAssistWord(word);
    const key = { normalizedWord_version: { normalizedWord, version: ASSIST_VERSION } };
    const deadline = now() + WAIT_MS;
    const token = randomUUID();
    let ownsLease = false;

    try {
      while (true) {
        const time = now();
        const entry = await table.findUnique({ where: key });
        if (entry?.expiresAt?.getTime() > time) {
          const data = validateAssistData(entry.response, normalizedWord);
          if (data) return { success: true, data };
        }
        if (!entry) {
          try {
            await table.create({ data: { normalizedWord, version: ASSIST_VERSION, leaseToken: token, leaseUntil: new Date(time + LEASE_MS) } });
            ownsLease = true;
          } catch (error) {
            if (error.code !== "P2002") throw error;
          }
        } else {
          const result = await table.updateMany({
            where: { normalizedWord, version: ASSIST_VERSION, updatedAt: entry.updatedAt, OR: [{ leaseUntil: null }, { leaseUntil: { lte: new Date(time) } }] },
            data: { leaseToken: token, leaseUntil: new Date(time + LEASE_MS) },
          });
          ownsLease = result.count === 1;
        }
        if (ownsLease) break;
        if (now() >= deadline) return { error: "AI Assist is already generating this word. Please try again shortly." };
        await sleep(400);
      }
    } catch {
      // Cache availability must not prevent using a working AI provider.
      log("AI Assist cache unavailable; generating without cache.");
      return (await generate()).result;
    }

    try {
      const { result, provider, model } = await generate();
      const data = result.success ? validateAssistData(result.data, normalizedWord) : null;
      if (data) {
        try {
          await table.updateMany({
            where: { normalizedWord, version: ASSIST_VERSION, leaseToken: token },
            data: { response: data, provider, model, expiresAt: new Date(now() + TTL_MS), leaseToken: null, leaseUntil: null },
          });
        } catch {
          log("AI Assist cache write failed; returning generated response.");
        }
      }
      return result;
    } finally {
      try {
        await table.updateMany({ where: { normalizedWord, version: ASSIST_VERSION, leaseToken: token }, data: { leaseToken: null, leaseUntil: null } });
      } catch {
        log("AI Assist cache lease release failed; lease will expire.");
      }
    }
  };
}
