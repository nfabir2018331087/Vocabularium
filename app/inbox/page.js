"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "../components/AuthProvider";
import { acceptAllSharedWords, acceptSharedWord, getInbox, markSharedWordSeen, rejectAllSharedWords, removeSharedWord } from "../actions/share";
import { getInboxPage } from "../../lib/data-client";
import { getWords } from "../actions/words";
import { clearCachedInboxPages, getCachedInbox, getCachedInboxPage, isInboxFresh, setCachedInbox, setCachedInboxPage, setCachedWords } from "../../lib/client-cache";

const PAGE_SIZE = 10;
const INBOX_TTL_MS = 2 * 60 * 1000;

function InboxLoading() {
  return (
    <div className="flex flex-col gap-4 pb-8 -mx-4 -mt-6">
      <div className="hero-gradient px-6 pt-10 pb-8 rounded-b-3xl">
        <div className="h-7 w-32 bg-white/20 rounded-lg" />
        <div className="h-4 w-56 bg-white/10 rounded mt-2" />
      </div>
      <div className="px-4 flex flex-col gap-2 mt-2">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 bg-surface-alt rounded-xl skeleton" />
        ))}
      </div>
    </div>
  );
}

export default function InboxPage() {
  const { loading, isGuest, user } = useAuth();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState(null);
  const [actionId, setActionId] = useState(null);
  const [actionType, setActionType] = useState(null);
  const [loadingInbox, setLoadingInbox] = useState(true);
  const [pageLoading, setPageLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const dialogRef = useRef(null);
  const requestRef = useRef(0);
  const busyRef = useRef(false);
  const currentUserRef = useRef(user?.id);
  currentUserRef.current = user?.id;
  const busy = actionId !== null;

  const loadPage = useCallback(async (requested, { force = false } = {}) => {
    const request = ++requestRef.current;
    const userId = currentUserRef.current;
    let cached = force ? null : getCachedInboxPage(userId, requested);
    // Reuse summary data from earlier versions, including persisted caches.
    if (!force && !cached && requested === 1) {
      const summary = getCachedInbox(userId);
      if (summary && summary.length < 200) {
        cached = { inbox: summary.slice(0, PAGE_SIZE), total: summary.length, page: 1, updatedAt: isInboxFresh(userId, INBOX_TTL_MS) ? Date.now() : 0 };
      }
    }
    if (cached) {
      setItems(cached.inbox);
      setTotal(cached.total);
      setPage(cached.page);
      setExpandedId(null);
      setLoadingInbox(false);
      if (Date.now() - cached.updatedAt < INBOX_TTL_MS) {
        setPageLoading(false);
        return;
      }
    }
    setPageLoading(true);
    try {
      const result = await getInboxPage({ page: requested });
      if (request !== requestRef.current || currentUserRef.current !== userId) return;
      if (result.error) {
        setNotice({ type: "error", message: result.error });
        return;
      }
      setItems(result.inbox);
      setTotal(result.total);
      setPage(result.page);
      setExpandedId(null);
      setCachedInboxPage(userId, result);
    } catch {
      if (request === requestRef.current) setNotice({ type: "error", message: "Unable to load inbox. Please try again." });
    } finally {
      if (request === requestRef.current) {
        setLoadingInbox(false);
        setPageLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (loading || isGuest) return;
    setItems([]);
    setTotal(0);
    setPage(1);
    setLoadingInbox(true);
    setConfirmation(null);
    setNotice(null);
    loadPage(1);
    const requests = requestRef;
    return () => { requests.current++; };
  }, [loading, isGuest, user?.id, loadPage]);

  useEffect(() => {
    if (confirmation && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [confirmation]);

  async function runAction(type, itemId = null) {
    if (busyRef.current) return;
    busyRef.current = true;
    const userId = user?.id;
    const bulk = type === "saveAll" || type === "rejectAll";
    setActionId(itemId || "bulk");
    setActionType(type);
    setNotice(null);
    try {
      const result = type === "saveAll" ? await acceptAllSharedWords(confirmation.before)
        : type === "rejectAll" ? await rejectAllSharedWords(confirmation.before)
        : type === "save" ? await acceptSharedWord(itemId)
        : await removeSharedWord(itemId);
      if (currentUserRef.current !== userId) return;
      if (result.error) {
        setConfirmation(null);
        setNotice({ type: "error", message: result.error });
        return;
      }
      setConfirmation(null);
      if (type === "saveAll") {
        setNotice({ type: "success", message: `Saved ${result.saved} new word${result.saved === 1 ? "" : "s"}. ${result.skipped} duplicate${result.skipped === 1 ? "" : "s"} skipped. Reviewed shares removed from your inbox.` });
      } else if (type === "rejectAll") {
        setNotice({ type: "success", message: `Removed ${result.removed} shared word${result.removed === 1 ? "" : "s"}.` });
      } else {
        setNotice({ type: "success", message: type === "save" ? (result.skipped ? "Already in your vocabulary. Removed the shared copy from your inbox." : "Word saved to your vocabulary.") : "Shared word removed." });
      }
      // This is the home/inbox-summary cache, not the current page's slice.
      // Remove affected old entries immediately, then fetch a fresh summary.
      const cached = getCachedInbox(userId) || [];
      setCachedInbox(userId, cached.filter((entry) => bulk ? new Date(entry.createdAt).getTime() > new Date(confirmation.before).getTime() : entry.id !== itemId));
      clearCachedInboxPages(userId);
      await loadPage(bulk ? 1 : page, { force: true });
      const summary = await getInbox();
      if (currentUserRef.current === userId) setCachedInbox(userId, summary.inbox || [], summary.total);
      if (type === "save" || type === "saveAll") {
        const wordsResult = await getWords();
        if (currentUserRef.current === userId && wordsResult.words) setCachedWords(userId, wordsResult.words);
      }
    } catch {
      if (currentUserRef.current === userId) {
        setConfirmation(null);
        setNotice({ type: "error", message: "Something went wrong. Refresh the inbox before trying again." });
      }
    } finally {
      busyRef.current = false;
      setActionId(null);
      setActionType(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (loading) return <InboxLoading />;
  if (isGuest) {
    return (
      <div className="flex flex-col gap-4 -mx-4 -mt-6 pb-8">
        <div className="hero-gradient px-6 pt-10 pb-8 rounded-b-3xl">
          <h1 className="text-2xl font-bold text-white">Inbox</h1>
          <p className="text-sm text-white/75 mt-0.5">Sign in to receive shared words</p>
        </div>
        <div className="px-4">
          <p className="text-sm text-text-secondary">Create an account or sign in to use inbox sharing.</p>
          <Link href="/auth/login" className="text-primary font-medium text-sm">
            Sign in
          </Link>
        </div>
      </div>
    );
  }
  if (loadingInbox) return <InboxLoading />;

  return (
    <div className="flex flex-col gap-4 -mx-4 -mt-6 pb-8">
      <div className="hero-gradient px-6 pt-10 pb-8 rounded-b-3xl">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="w-8 h-8 flex items-center justify-center rounded-full bg-white/20 hover:bg-white/30 text-white transition-colors shrink-0"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-white">Inbox</h1>
            <p className="text-sm text-white/75 mt-0.5">
              You have {total} word{total === 1 ? "" : "s"} shared with you
            </p>
          </div>
        </div>
        {total > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <button
              onClick={() => setConfirmation({ type: "rejectAll", count: total, before: new Date().toISOString() })}
              disabled={busy || pageLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/30 bg-white/10 text-white text-xs font-medium hover:bg-white/20 transition-colors disabled:opacity-50"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6" /></svg>
              {busy && actionType === "rejectAll" ? "Removing…" : "Remove all"}
            </button>
            <button
              onClick={() => setConfirmation({ type: "saveAll", count: total, before: new Date().toISOString() })}
              disabled={busy || pageLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-indigo-700 text-xs font-semibold hover:bg-white/90 transition-colors disabled:opacity-50"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5"><path d="m5 12 4 4L19 6" /></svg>
              {busy && actionType === "saveAll" ? "Saving…" : "Save all"}
            </button>
          </div>
        )}
      </div>

      <div className="px-4 flex flex-col gap-2 mt-1">
        {notice && (
          <p role={notice.type === "error" ? "alert" : "status"} className={`rounded-xl border p-3 text-sm ${notice.type === "error" ? "border-red-500/30 text-red-500 bg-red-500/5" : "border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"}`}>
            {notice.message}
          </p>
        )}
        <div aria-busy={pageLoading} className={`flex flex-col gap-2 ${pageLoading ? "opacity-50 pointer-events-none" : ""}`}>
        {items.length === 0 ? (
          <div className="text-center py-16 flex flex-col items-center gap-3">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="w-8 h-8 text-primary">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                <polyline points="22,6 12,13 2,6" />
              </svg>
            </div>
            <p className="text-text-secondary text-sm">No shared words yet.</p>
            <Link href="/" className="text-primary font-medium text-sm">Back to Home</Link>
          </div>
        ) : (
          items.map((item) => {
            const senderName = item.sender?.name || item.sender?.email || "Unknown sender";
            const isExpanded = expandedId === item.id;
            return (
              <div key={item.id} className="rounded-xl border border-border bg-surface-alt p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm">{item.word}</p>
                    <p className="text-xs text-text-secondary truncate">{item.meaningEn}</p>
                    <p className="text-[11px] text-text-secondary mt-1">From: {senderName}</p>
                  </div>
                  <button
                    onClick={() => {
                      const next = isExpanded ? null : item.id;
                      setExpandedId(next);
                      if (!isExpanded && item.isNew) {
                        markSharedWordSeen(item.id).then((result) => {
                          if (!result.error && currentUserRef.current === user.id) {
                            setItems((prev) => prev.map((i) => i.id === item.id ? { ...i, isNew: false } : i));
                            const cached = getCachedInbox(user.id);
                            if (cached) setCachedInbox(user.id, cached.map((i) => i.id === item.id ? { ...i, isNew: false } : i));
                          }
                        }).catch(() => {});
                      }
                    }}
                    disabled={busy || pageLoading}
                    aria-expanded={isExpanded}
                    className="text-xs font-medium text-primary hover:text-primary-dark inline-flex items-center gap-1"
                  >
                    {isExpanded ? "Hide" : "View"}
                    {isExpanded ? (
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                        <polyline points="18 15 12 9 6 15" />
                      </svg>
                    ) : (
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    )}
                  </button>
                </div>

                {isExpanded && (
                  <div className="mt-3 text-xs text-text-secondary flex flex-col gap-2">
                    {item.partOfSpeech && (
                      <div>
                        <span className="text-text font-medium">Part of speech:</span> {item.partOfSpeech}
                      </div>
                    )}
                    <div>
                      <span className="text-text font-medium">Meaning:</span> {item.meaningEn}
                    </div>
                    {item.meaningBn && (
                      <div>
                        <span className="text-text font-medium">Bangla:</span> {item.meaningBn}
                      </div>
                    )}
                    {item.explanation && (
                      <div>
                        <span className="text-text font-medium">Explanation:</span> {item.explanation}
                      </div>
                    )}
                    {item.examples?.length > 0 && (
                      <div>
                        <span className="text-text font-medium">Examples:</span> {item.examples.join(" · ")}
                      </div>
                    )}
                    {item.tags?.length > 0 && (
                      <div>
                        <span className="text-text font-medium">Tags:</span> {item.tags.join(", ")}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        onClick={() => runAction("remove", item.id)}
                        disabled={busy || pageLoading}
                        className="px-3 py-1.5 rounded-lg bg-surface-alt border border-border text-xs font-semibold text-text-secondary hover:text-text hover:border-text-secondary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {actionId === item.id && actionType === "remove" ? "Removing..." : "Remove"}
                      </button>
                      <button
                        onClick={() => runAction("save", item.id)}
                        disabled={busy || pageLoading}
                        className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {actionId === item.id && actionType === "save" ? "Saving..." : "Save"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
        </div>
        <div className="flex items-center justify-between gap-3 pt-2">
          <p className="text-xs text-text-secondary" aria-live="polite">{total > 0 ? `Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total)} of ${total}` : "Showing 0 of 0"}</p>
          <button onClick={() => loadPage(page, { force: true })} disabled={busy || pageLoading} className="min-h-10 px-3 text-xs font-medium text-primary disabled:opacity-50">{pageLoading ? "Loading…" : "Refresh"}</button>
        </div>
        {total > 0 && (
          <nav aria-label="Inbox pagination" className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="px-3 py-2 rounded-lg text-xs font-medium border bg-primary text-white border-primary shadow-sm shadow-primary/25" aria-label="10 words per page">10</span>
            <span className="text-xs text-text-secondary" aria-live="polite">Page {page} of {totalPages}</span>
            <div className="flex items-center gap-2">
              <button onClick={() => loadPage(page - 1)} disabled={page === 1 || busy || pageLoading} className="px-3.5 py-2 rounded-lg text-xs font-medium bg-surface-alt border border-border text-text-secondary disabled:opacity-50">Prev</button>
              <button onClick={() => loadPage(page + 1)} disabled={page === totalPages || busy || pageLoading} className="px-3.5 py-2 rounded-lg text-xs font-medium bg-surface-alt border border-border text-text-secondary disabled:opacity-50">Next</button>
            </div>
          </nav>
        )}
      </div>
      {confirmation && (
        <dialog ref={dialogRef} aria-labelledby="inbox-confirm-title" aria-describedby="inbox-confirm-description" onCancel={(event) => { if (busy) event.preventDefault(); else setConfirmation(null); }} className="m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-2xl border border-border bg-surface text-text p-6 shadow-xl backdrop:bg-black/50">
          <h2 id="inbox-confirm-title" className="text-lg font-semibold">{confirmation.type === "saveAll" ? "Save all shared words?" : "Remove all shared words?"}</h2>
          <p id="inbox-confirm-description" className="text-sm text-text-secondary leading-relaxed mt-3">
            {confirmation.type === "saveAll"
              ? `Save the ${confirmation.count} shared words across all pages to your vocabulary and clear those shares from your inbox? Words you already have will be skipped, keeping your existing definitions and edits.`
              : `Remove the ${confirmation.count} shared words across all pages without saving them? This cannot be undone. Words already saved in your vocabulary will stay.`}
            {" "}New shares received after opening this confirmation will stay in your inbox.
          </p>
          <div className="flex justify-end gap-2 mt-5">
            <button autoFocus onClick={() => setConfirmation(null)} disabled={busy} className="min-h-11 px-4 rounded-lg border border-border text-sm font-medium disabled:opacity-50">Cancel</button>
            <button onClick={() => runAction(confirmation.type)} disabled={busy} className={`min-h-11 px-4 rounded-lg text-white text-sm font-semibold disabled:opacity-50 ${confirmation.type === "saveAll" ? "bg-primary hover:bg-primary-dark" : "bg-red-600 hover:bg-red-700"}`}>
              {busy ? "Working…" : confirmation.type === "saveAll" ? "Save all" : "Remove all"}
            </button>
          </div>
        </dialog>
      )}
    </div>
  );
}
