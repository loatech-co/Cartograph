"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type SaveStatus = "idle" | "saving" | "saved" | "offline" | "error" | "auth";

type DbError = { message: string; code?: string; status?: number };
type Job = { key: string; run: () => Promise<{ error: DbError | null }> };

const isAuthError = (e: DbError) => e.status === 401 || e.code === "PGRST301" || /jwt|token is expired|not authenticated/i.test(e.message);
const isNetwork = (e: DbError) => /fetch|network|Load failed/i.test(e.message);

/**
 * Write queue for canvas edits. Jobs with the same key collapse (only a card's last position is
 * sent). Network failures keep the queue and retry with backoff and on `online` (EC5.8); expired
 * sessions pause it until the user signs in again (EC1.6).
 */
export function useSaver(opts: { onRejected?: (message: string) => void } = {}) {
  const onRejected = useRef(opts.onRejected);
  useEffect(() => {
    onRejected.current = opts.onRejected;
  });
  const queue = useRef(new Map<string, Job>());
  const running = useRef(false);
  const attempt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [pending, setPending] = useState(0);

  useEffect(() => {
    flushRef.current = async () => {
      if (running.current) return;
      running.current = true;
      try {
        while (queue.current.size) {
          const [key, job] = queue.current.entries().next().value as [string, Job];
          setStatus("saving");
          let res: { error: DbError | null };
          try {
            res = await job.run();
          } catch (e) {
            res = { error: { message: String((e as Error)?.message ?? e) } };
          }
          if (res.error) {
            if (isAuthError(res.error)) {
              setStatus("auth");
              return;
            }
            if (isNetwork(res.error) || !navigator.onLine) {
              setStatus("offline");
              attempt.current++;
              timer.current = setTimeout(() => void flushRef.current(), Math.min(30000, 1000 * 2 ** attempt.current));
              return;
            }
            // Validation or permission error: drop this job, report it, keep going.
            queue.current.delete(key);
            setPending(queue.current.size);
            setStatus("error");
            onRejected.current?.(res.error.message);
            continue;
          }
          // Keep the job if a newer one replaced it while this one ran.
          if (queue.current.get(key) === job) queue.current.delete(key);
          setPending(queue.current.size);
          attempt.current = 0;
        }
        setStatus((s) => (s === "error" ? s : "saved"));
      } finally {
        running.current = false;
      }
    };
  }, []);

  const enqueue = useCallback((key: string, run: Job["run"]) => {
    queue.current.set(key, { key, run });
    setPending(queue.current.size);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), 350);
  }, []);

  const retry = useCallback(() => void flushRef.current(), []);

  useEffect(() => {
    const resume = () => {
      if (queue.current.size) void flushRef.current();
    };
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (queue.current.size) e.preventDefault();
    };
    window.addEventListener("online", resume);
    window.addEventListener("focus", resume); // back from signing in again in another tab
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("online", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, []);

  return { enqueue, status, pending, retry };
}

/** Session-scoped undo/redo of canvas operations. */
export type Op = { label: string; undo: () => void; redo: () => void };

export function useHistory(limit = 100) {
  const [stacks, setStacks] = useState<{ past: Op[]; future: Op[] }>({ past: [], future: [] });
  const push = useCallback((op: Op) => setStacks((s) => ({ past: [...s.past.slice(-(limit - 1)), op], future: [] })), [limit]);
  const undo = useCallback((): Op | null => {
    const op = stacks.past.at(-1);
    if (!op) return null;
    op.undo();
    setStacks((s) => ({ past: s.past.slice(0, -1), future: [...s.future, op] }));
    return op;
  }, [stacks]);
  const redo = useCallback((): Op | null => {
    const op = stacks.future.at(-1);
    if (!op) return null;
    op.redo();
    setStacks((s) => ({ past: [...s.past, op], future: s.future.slice(0, -1) }));
    return op;
  }, [stacks]);
  return { push, undo, redo, canUndo: stacks.past.length > 0, canRedo: stacks.future.length > 0 };
}
