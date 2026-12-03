// A deadline for everything one job does. `withDeadline(ms, fn)` runs fn with an AbortSignal that
// fires after ms (or when the caller aborts it); every RPC and Coingecko call made inside fn,
// however deep, reads it through AsyncLocalStorage: it refuses to start once the deadline has
// passed, and an in-flight request is cut short. Nothing inside a job can wait forever.
import { AsyncLocalStorage } from "node:async_hooks";

export class DeadlineError extends Error {
  constructor(public label: string, public ms: number) {
    super(`${label} stopped after ${Math.round(ms / 1000)} s: its time limit was reached.`);
    this.name = "DeadlineError";
  }
}

interface Ctx {
  signal: AbortSignal;
  label: string;
  ms: number;
}
const als = new AsyncLocalStorage<Ctx>();

/** The current job's abort signal, if it runs under a deadline. */
export const deadlineSignal = (): AbortSignal | undefined => als.getStore()?.signal;

/** Throw if the current job's deadline has passed or the job was cancelled. */
export function checkDeadline(): void {
  const c = als.getStore();
  if (c?.signal.aborted) throw new DeadlineError(c.label, c.ms);
}

/** A fetch signal: its own timeout, and the job's deadline. */
export function fetchSignal(timeoutMs: number): AbortSignal {
  const own = AbortSignal.timeout(timeoutMs);
  const job = deadlineSignal();
  return job ? AbortSignal.any([own, job]) : own;
}

/**
 * Run fn under a deadline. The returned promise rejects with a DeadlineError when the time is up,
 * even if fn is stuck on something that ignores the signal; `controller.abort()` cancels early.
 */
export function withDeadline<T>(ms: number, label: string, fn: () => Promise<T>, controller = new AbortController()): Promise<T> {
  const timer = setTimeout(() => controller.abort(), ms);
  timer.unref?.();
  const run = als.run({ signal: controller.signal, label, ms }, fn);
  const stop = new Promise<never>((_, rej) => {
    const fire = () => rej(new DeadlineError(label, ms));
    if (controller.signal.aborted) fire();
    else controller.signal.addEventListener("abort", fire, { once: true });
  });
  return Promise.race([run, stop]).finally(() => clearTimeout(timer));
}
