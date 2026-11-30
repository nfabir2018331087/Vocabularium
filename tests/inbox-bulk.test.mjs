import { test } from "node:test";
import assert from "node:assert/strict";
import { readInboxPage, rejectInboxWords, saveInboxWords } from "../lib/inbox-bulk.js";

const share = (id, word, recipientId = "me", createdAt = new Date(1000)) => ({ id, word, recipientId, createdAt, meaningEn: "Shared definition", meaningBn: null, partOfSpeech: "Noun", explanation: null, examples: [], tags: [] });

function database(entries, words = [], failDelete = false) {
  const state = { entries: structuredClone(entries), words: structuredClone(words), attempts: 0, conflicts: 0 };
  return {
    state,
    async $transaction(run, options) {
      assert.equal(options.isolationLevel, "Serializable");
      state.attempts++;
      if (state.conflicts-- > 0) throw Object.assign(new Error("conflict"), { code: "P2034" });
      const draft = structuredClone(state);
      const result = await run({
        sharedWord: {
          async findMany({ where }) {
            return draft.entries.filter((e) => e.recipientId === where.recipientId && (!where.id || e.id === where.id) && (!where.createdAt || e.createdAt <= where.createdAt.lte));
          },
          async deleteMany({ where }) {
            if (failDelete) throw new Error("delete failed");
            draft.entries = draft.entries.filter((e) => !(e.recipientId === where.recipientId && where.id.in.includes(e.id)));
          },
        },
        word: {
          async findMany({ where }) { return draft.words.filter((w) => w.userId === where.userId); },
          async createMany({ data }) { draft.words.push(...data); },
        },
      });
      state.entries = draft.entries; state.words = draft.words;
      return result;
    },
  };
}

test("bulk save processes more than the old 200-entry limit and scopes to recipient", async () => {
  const db = database([...Array.from({ length: 215 }, (_, i) => share(String(i), `word${i}`)), share("other", "private", "someone-else")]);
  const result = await saveInboxWords(db, "me", { before: new Date(2000) });
  assert.equal(result.saved, 215);
  assert.equal(result.processed, 215);
  assert.deepEqual(db.state.entries.map((e) => e.id), ["other"]);
  assert.ok(db.state.words.every((w) => w.userId === "me"));
});

test("existing words and repeated shares are skipped without overwriting personal edits", async () => {
  const db = database([share("1", "Resilient"), share("2", "novel"), share("3", "NOVEL")], [{ word: "resilient", userId: "me", meaningEn: "My edited definition" }]);
  const result = await saveInboxWords(db, "me");
  assert.equal(result.saved, 1);
  assert.equal(result.skipped, 2);
  assert.equal(db.state.words[0].meaningEn, "My edited definition");
  assert.equal(db.state.entries.length, 0);
});

test("shares received after confirmation are preserved", async () => {
  const db = database([share("old", "old"), share("new", "new", "me", new Date(3000))]);
  await saveInboxWords(db, "me", { before: new Date(2000) });
  assert.deepEqual(db.state.entries.map((e) => e.id), ["new"]);
});

test("single accept cannot read another user's share", async () => {
  const db = database([share("private", "secret", "other")]);
  const result = await saveInboxWords(db, "me", { id: "private" });
  assert.match(result.error, /not found/);
  assert.equal(db.state.entries.length, 1);
  assert.equal(db.state.words.length, 0);
});

test("save and inbox removal roll back together on failure", async () => {
  const db = database([share("1", "word")], [], true);
  await assert.rejects(saveInboxWords(db, "me"), /delete failed/);
  assert.equal(db.state.words.length, 0);
  assert.equal(db.state.entries.length, 1);
});

test("serialization conflicts retry within a bounded budget", async () => {
  const db = database([share("1", "word")]); db.state.conflicts = 2;
  assert.equal((await saveInboxWords(db, "me")).saved, 1);
  assert.equal(db.state.attempts, 3);
  const blocked = database([]); blocked.state.conflicts = 4;
  await assert.rejects(saveInboxWords(blocked, "me"), { code: "P2034" });
  assert.equal(blocked.state.attempts, 3);
});

test("pagination clamps removed last pages, handles empty inboxes, and scopes both reads", async () => {
  for (const [total, requested, expectedPage, expectedLength] of [[23, 2, 2, 10], [21, 99, 3, 1], [20, 3, 2, 10], [0, 9, 1, 0], [23, -1, 1, 10], [23, NaN, 1, 10]]) {
    const db = { async $transaction(run, options) {
      assert.equal(options.isolationLevel, "RepeatableRead");
      return run({ sharedWord: {
        async count({ where }) { assert.equal(where.recipientId, "me"); return total; },
        async findMany(query) {
          assert.equal(query.where.recipientId, "me");
          assert.deepEqual(query.orderBy, [{ createdAt: "desc" }, { id: "desc" }]);
          assert.equal(query.take, 10);
          return Array.from({ length: total }, (_, i) => i).slice(query.skip, query.skip + query.take);
        },
      } });
    } };
    const result = await readInboxPage(db, "me", requested);
    assert.equal(result.page, expectedPage);
    assert.equal(result.inbox.length, expectedLength);
    assert.equal(result.total, total);
  }
});

test("reject all targets only recipient shares before confirmation and never saved words", async () => {
  const before = new Date(2000);
  let entries = [share("1", "old"), share("2", "new", "me", new Date(3000)), share("3", "other", "someone-else")];
  const db = { sharedWord: { async deleteMany({ where }) {
    const oldLength = entries.length;
    entries = entries.filter((e) => !(e.recipientId === where.recipientId && e.createdAt <= where.createdAt.lte));
    return { count: oldLength - entries.length };
  } } };
  assert.deepEqual(await rejectInboxWords(db, "me", before), { success: true, removed: 1 });
  assert.deepEqual(entries.map((e) => e.id), ["2", "3"]);
});
