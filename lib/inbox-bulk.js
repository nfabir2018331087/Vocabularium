export async function readInboxPage(db, userId, page = 1) {
  const pageSize = 10;
  const requested = Number.isSafeInteger(page) ? Math.max(1, page) : 1;
  return db.$transaction(async (tx) => {
    const total = await tx.sharedWord.count({ where: { recipientId: userId } });
    const current = Math.min(requested, Math.max(1, Math.ceil(total / pageSize)));
    const inbox = await tx.sharedWord.findMany({
      where: { recipientId: userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (current - 1) * pageSize,
      take: pageSize,
      include: { sender: { select: { name: true, email: true } } },
    });
    return { inbox, total, page: current };
  }, { isolationLevel: "RepeatableRead" });
}

export async function rejectInboxWords(db, userId, before) {
  const result = await db.sharedWord.deleteMany({ where: { recipientId: userId, createdAt: { lte: before } } });
  return { success: true, removed: result.count };
}

// Save the selected inbox snapshot atomically. Serializable isolation and
// retries prevent two concurrent accept requests from creating duplicates.
export async function saveInboxWords(db, userId, { id, before } = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        const entries = await tx.sharedWord.findMany({
          where: { recipientId: userId, ...(id ? { id } : {}), ...(before ? { createdAt: { lte: before } } : {}) },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        });
        if (id && !entries.length) return { error: "Shared word not found" };
        const existing = await tx.word.findMany({ where: { userId }, select: { word: true } });
        const owned = new Set(existing.map((w) => w.word.trim().toLowerCase()));
        const data = [];
        for (const entry of entries) {
          const key = entry.word.trim().toLowerCase();
          if (owned.has(key)) continue;
          owned.add(key);
          const { word, meaningEn, meaningBn, partOfSpeech, explanation, examples, tags } = entry;
          data.push({ word, meaningEn, meaningBn, partOfSpeech, explanation, examples, tags, userId });
        }
        if (data.length) await tx.word.createMany({ data });
        // Delete only entries actually read, so arrivals during processing stay.
        if (entries.length) await tx.sharedWord.deleteMany({ where: { recipientId: userId, id: { in: entries.map((e) => e.id) } } });
        return { success: true, saved: data.length, skipped: entries.length - data.length, processed: entries.length };
      }, { isolationLevel: "Serializable", timeout: 20_000 });
    } catch (error) {
      if (error.code !== "P2034" || attempt === 2) throw error;
    }
  }
}
