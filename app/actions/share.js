"use server";

import { revalidatePath } from "next/cache";
import prisma from "../../lib/prisma";
import { getAuthenticatedUserId, getAuthenticatedUserIdWithSync } from "../../lib/auth-helpers";
import { readInboxPage, rejectInboxWords, saveInboxWords } from "../../lib/inbox-bulk";

const MAX_INBOX = 200;

export async function shareWord({ wordId, recipientEmail }) {
  const userId = await getAuthenticatedUserIdWithSync();
  if (!userId) return { error: "Not authenticated" };

  const email = (recipientEmail || "").trim().toLowerCase();
  if (!email) return { error: "Recipient email is required" };

  const recipient = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });

  if (!recipient) return { error: "No user found with that email." };
  if (recipient.id === userId) return { error: "You cannot share a word with yourself." };

  const word = await prisma.word.findFirst({
    where: { id: wordId, userId },
  });

  if (!word) return { error: "Word not found" };

  try {
    await prisma.sharedWord.create({
      data: {
        word: word.word,
        meaningEn: word.meaningEn,
        meaningBn: word.meaningBn,
        partOfSpeech: word.partOfSpeech,
        explanation: word.explanation,
        examples: word.examples,
        tags: word.tags,
        senderId: userId,
        recipientId: recipient.id,
      },
    });

    revalidatePath("/");
    return { success: true };
  } catch (err) {
    console.error("Failed to share word:", err);
    return { error: "Failed to share word. Please try again." };
  }
}

export async function getInbox() {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { inbox: [], unread: 0 };

  try {
    const inbox = await prisma.sharedWord.findMany({
      where: { recipientId: userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: MAX_INBOX,
      select: {
        id: true,
        word: true,
        meaningEn: true,
        meaningBn: true,
        partOfSpeech: true,
        explanation: true,
        examples: true,
        tags: true,
        createdAt: true,
        isNew: true,
        sender: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    });
    const unread = inbox.filter((i) => i.isNew).length;
    const total = await prisma.sharedWord.count({ where: { recipientId: userId } });
    return { inbox, unread, total };
  } catch (err) {
    console.error("Failed to load inbox:", err);
    return { inbox: [], unread: 0 };
  }
}

export async function markSharedWordSeen(id) {
  const userId = await getAuthenticatedUserIdWithSync();
  if (!userId) return { error: "Not authenticated" };

  try {
    await prisma.sharedWord.updateMany({
      where: { id, recipientId: userId, isNew: true },
      data: { isNew: false },
    });
    return { success: true };
  } catch (err) {
    console.error("Failed to mark shared word seen:", err);
    return { error: "Failed to update inbox." };
  }
}

export async function acceptSharedWord(id) {
  const userId = await getAuthenticatedUserIdWithSync();
  if (!userId) return { error: "Not authenticated" };

  try {
    if (typeof id !== "string" || !id) return { error: "Invalid shared word" };
    const result = await saveInboxWords(prisma, userId, { id });
    if (result.error) return result;

    revalidatePath("/");
    revalidatePath("/words");
    revalidatePath("/inbox");
    return result;
  } catch (err) {
    console.error("Failed to accept shared word:", err);
    return { error: "Failed to save shared word." };
  }
}

export async function getInboxPage({ page = 1 } = {}) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { error: "Not authenticated", inbox: [], total: 0, page: 1 };
  try {
    return await readInboxPage(prisma, userId, page);
  } catch (error) {
    console.error("Failed to load inbox page:", error);
    return { error: "Failed to load inbox. Please try again.", inbox: [], total: 0, page: 1 };
  }
}

// The confirmation timestamp bounds the operation across every page. Shares
// arriving after the dialog opens are left for the next review.
function confirmationDate(value) {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Date(Math.min(date.getTime(), Date.now()));
}

export async function acceptAllSharedWords(before) {
  const userId = await getAuthenticatedUserIdWithSync();
  if (!userId) return { error: "Not authenticated" };
  const cutoff = confirmationDate(before);
  if (!cutoff) return { error: "Please confirm the action again." };
  try {
    const result = await saveInboxWords(prisma, userId, { before: cutoff });
    revalidatePath("/");
    revalidatePath("/words");
    revalidatePath("/inbox");
    return result;
  } catch (error) {
    console.error("Failed to save inbox:", error);
    return { error: "Failed to save shared words. Please try again." };
  }
}

export async function rejectAllSharedWords(before) {
  const userId = await getAuthenticatedUserIdWithSync();
  if (!userId) return { error: "Not authenticated" };
  const cutoff = confirmationDate(before);
  if (!cutoff) return { error: "Please confirm the action again." };
  try {
    const result = await rejectInboxWords(prisma, userId, cutoff);
    revalidatePath("/");
    revalidatePath("/inbox");
    return result;
  } catch (error) {
    console.error("Failed to reject inbox:", error);
    return { error: "Failed to reject shared words. Please try again." };
  }
}

export async function removeSharedWord(id) {
  const userId = await getAuthenticatedUserIdWithSync();
  if (!userId) return { error: "Not authenticated" };

  try {
    await prisma.sharedWord.deleteMany({
      where: { id, recipientId: userId },
    });
    revalidatePath("/");
    return { success: true };
  } catch (err) {
    console.error("Failed to remove shared word:", err);
    return { error: "Failed to remove shared word." };
  }
}
