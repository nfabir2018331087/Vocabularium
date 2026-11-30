import { test } from "node:test";
import assert from "node:assert/strict";
import { ASSIST_VERSION, createAssistCache, normalizeAssistWord, validateAssistData } from "../lib/ai-assist-cache.js";

const payload = (word = "resilient") => ({ word, meaningEn: "Able to recover quickly", meaningBn: "সহনশীল", partOfSpeech: "Adjective", explanation: "", examples: ["She is resilient."], tags: [] });
const generated = () => ({ result: { success: true, data: payload() }, provider: "gemini", model: "test-model" });

// Simulates independent instances sharing atomic database operations.
function database() {
  const rows = new Map();
  let revision = 0;
  const id = (v) => `${v.normalizedWord}:${v.version}`;
  return {
    rows,
    async findUnique({ where }) { const row = rows.get(id(where.normalizedWord_version)); return row ? structuredClone(row) : null; },
    async create({ data }) {
      const key = id(data);
      if (rows.has(key)) throw Object.assign(new Error("duplicate"), { code: "P2002" });
      rows.set(key, { ...data, updatedAt: new Date(++revision) });
    },
    async updateMany({ where, data }) {
      const row = rows.get(id(where));
      if (!row || (where.leaseToken && row.leaseToken !== where.leaseToken)) return { count: 0 };
      if (where.updatedAt && +where.updatedAt !== +row.updatedAt) return { count: 0 };
      if (where.OR && row.leaseUntil && row.leaseUntil > where.OR[1].leaseUntil.lte) return { count: 0 };
      Object.assign(row, data, { updatedAt: new Date(++revision) });
      return { count: 1 };
    },
  };
}
const quiet = () => {};

test("normalization preserves meaningful punctuation/accents; malformed data is rejected", () => {
  assert.equal(normalizeAssistWord("  Cafe\u0301  AU  LAIT "), "café au lait");
  assert.equal(normalizeAssistWord("re-sign"), "re-sign");
  for (const bad of [{ ...payload(), meaningEn: 7 }, { ...payload(), examples: [{}] }, { ...payload(), word: "other" }, { ...payload(), meaningEn: "" }, { ...payload(), partOfSpeech: "invented" }]) assert.equal(validateAssistData(bad, "resilient"), null);
  assert.equal(validateAssistData({ ...payload(), partOfSpeech: "adjective" }, "resilient").partOfSpeech, "Adjective");
});

test("separate callers reuse a cached response and edits do not mutate it", async () => {
  const table = database(); let calls = 0;
  const generate = async () => { calls++; return generated(); };
  const first = await createAssistCache({ table })("resilient", generate);
  first.data.meaningEn = "Personal edit";
  const second = await createAssistCache({ table })(" RESILIENT ", generate);
  assert.equal(calls, 1);
  assert.equal(second.data.meaningEn, payload().meaningEn);
  assert.equal(table.rows.values().next().value.model, "test-model");
});

test("independent instances coordinate simultaneous misses", async () => {
  const table = database(); let calls = 0;
  const generate = async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return generated(); };
  const options = { table, sleep: () => new Promise((r) => setTimeout(r, 5)) };
  const results = await Promise.all(Array.from({ length: 6 }, () => createAssistCache(options)("resilient", generate)));
  assert.equal(calls, 1);
  assert.ok(results.every((r) => r.success));
});

test("errors and invalid successes are never cached; leases are released", async () => {
  for (const result of [{ error: "not found" }, { error: "provider unavailable" }, { success: true, data: { ...payload(), examples: [4] } }]) {
    const table = database(); const run = createAssistCache({ table });
    await run("resilient", async () => ({ result }));
    assert.equal(table.rows.values().next().value.response, undefined);
    assert.equal(table.rows.values().next().value.leaseToken, null);
    assert.ok((await run("resilient", async () => generated())).success);
  }
});

test("expiry, version changes, corrupt cache data and crashed owners permit regeneration", async () => {
  for (const patch of [{ expiresAt: new Date(0) }, { response: { invalid: true } }, { response: null, leaseToken: "crashed", leaseUntil: new Date(0) }, { version: ASSIST_VERSION - 1 }]) {
    const table = database(); let calls = 0;
    const data = { normalizedWord: "resilient", version: ASSIST_VERSION, response: payload(), expiresAt: new Date(Date.now() + 100_000), ...patch };
    await table.create({ data });
    const result = await createAssistCache({ table })("resilient", async () => { calls++; return generated(); });
    assert.ok(result.success);
    assert.equal(calls, 1);
  }
});

test("cache read/write failures still return generated answers", async () => {
  const unavailable = { async findUnique() { throw new Error("offline"); } };
  assert.ok((await createAssistCache({ table: unavailable, log: quiet })("resilient", async () => generated())).success);
  const table = database(); table.updateMany = async () => { throw new Error("offline"); };
  assert.ok((await createAssistCache({ table, log: quiet })("resilient", async () => generated())).success);
});

test("waiters stop after the wait budget rather than generate duplicates", async () => {
  const table = database(); let time = 1000;
  await table.create({ data: { normalizedWord: "resilient", version: ASSIST_VERSION, leaseToken: "owner", leaseUntil: new Date(time + 60_000) } });
  const result = await createAssistCache({ table, now: () => time, sleep: async (ms) => { time += ms; } })("resilient", () => assert.fail("must not generate"));
  assert.match(result.error, /already generating/);
});

test("an expired lease owner cannot overwrite a newer result", async () => {
  const table = database(); let time = 1000; let release;
  const pending = new Promise((r) => { release = r; });
  const run = createAssistCache({ table, now: () => time });
  const old = run("resilient", async () => { await pending; return generated(); });
  await new Promise((r) => setTimeout(r, 0));
  time += 61_000;
  await run("resilient", async () => ({ ...generated(), result: { success: true, data: { ...payload(), meaningEn: "Newer result" } } }));
  release(); await old;
  assert.equal(table.rows.values().next().value.response.meaningEn, "Newer result");
});
