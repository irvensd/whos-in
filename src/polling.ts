export const POLL_MS = 5000;
const MAX_POLL_MS = 30_000;

/** Wait longer after each failed attempt so an unreachable server is not hammered. */
export function pollDelay(failures: number): number {
  return Math.min(POLL_MS * 2 ** failures, MAX_POLL_MS);
}

/**
 * Runs `poll` repeatedly without overlap. `poll` resolves to whether it succeeded.
 * Returns controls to pause, resume immediately, or stop for good.
 */
export function startPolling(poll: () => Promise<boolean>, { delay = 0, paused = false } = {}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let stopped = false;
  let failures = 0;

  function schedule(wait: number) {
    clearTimeout(timer);
    if (!stopped && !paused) timer = setTimeout(run, wait);
  }

  async function run() {
    if (running || stopped) return;
    running = true;
    const ok = await poll().catch(() => false);
    running = false;
    failures = ok ? 0 : failures + 1;
    schedule(pollDelay(failures));
  }

  schedule(delay);
  return {
    pause() {
      paused = true;
      clearTimeout(timer);
    },
    resume() {
      if (!paused) return;
      paused = false;
      failures = 0;
      schedule(0);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
