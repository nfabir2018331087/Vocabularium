import { test } from "node:test";
import assert from "node:assert/strict";

test("prefetched inbox warms paginated cache, persists, and clears on account changes", async () => {
  const storage = new Map();
  const events = {};
  globalThis.window = {
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    addEventListener: (name, fn) => { events[name] = fn; },
    requestIdleCallback: () => {},
  };
  globalThis.document = { addEventListener() {} };
  try {
    const cache = await import("../lib/client-cache.js");
    // A page can be cached before the other background requests complete.
    cache.setCachedInboxPage("me", { inbox: [{ id: "later" }], total: 205, page: 2 });
    cache.setCachedWords("me", [{ id: "word" }]);
    assert.equal(cache.getCachedWords("me").length, 1);

    const items = Array.from({ length: 200 }, (_, i) => ({ id: String(i) }));
    cache.setCachedInbox("me", items, 205);
    assert.equal(cache.getCachedInboxPage("me").total, 205);
    assert.equal(cache.getCachedInboxPage("me").inbox.length, 10);
    assert.equal(cache.getCachedInboxPage("other"), null);
    assert.equal(cache.getCachedInboxPage("me", 2), null, "summary changes invalidate older pages");
    events.pagehide();
    const persisted = JSON.parse(storage.get("vocabularium.clientCache.v1"));
    assert.equal(persisted.inboxPagesByUser.me[1].total, 205);

    cache.setCachedInboxPage("me", { inbox: [{ id: "later" }], total: 205, page: 2 });
    assert.equal(cache.getCachedInboxPage("me", 2).inbox[0].id, "later");
    cache.clearCachedInboxPages("me");
    assert.equal(cache.getCachedInboxPage("me", 2), null);
    cache.setCachedInbox("me", []);
    assert.equal(cache.getCachedInboxPage("me").total, 0);
    cache.clearUserCache("me");
    assert.equal(cache.getCachedInboxPage("me"), null);
    cache.setCachedInbox("me", [{ id: "new" }]);
    cache.clearAllCache();
    assert.equal(cache.getCachedInboxPage("me"), null);
    assert.equal(storage.size, 0);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});
