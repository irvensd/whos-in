import { POLL_MS, pollDelay, startPolling } from './polling';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('never overlaps requests and stops cleanly', async () => {
  let finish: (ok: boolean) => void = () => undefined;
  const poll = jest.fn(() => new Promise<boolean>((resolve) => { finish = resolve; }));
  const polling = startPolling(poll);
  await jest.advanceTimersByTimeAsync(POLL_MS * 3);
  expect(poll).toHaveBeenCalledTimes(1);
  finish(true);
  await jest.advanceTimersByTimeAsync(POLL_MS);
  expect(poll).toHaveBeenCalledTimes(2);
  polling.stop();
  finish(true);
  await jest.advanceTimersByTimeAsync(POLL_MS * 3);
  expect(poll).toHaveBeenCalledTimes(2);
});

it('waits while paused and refreshes right away on resume', async () => {
  const poll = jest.fn(async () => true);
  const polling = startPolling(poll, { paused: true });
  await jest.advanceTimersByTimeAsync(POLL_MS * 3);
  expect(poll).not.toHaveBeenCalled();
  polling.resume();
  await jest.advanceTimersByTimeAsync(0);
  expect(poll).toHaveBeenCalledTimes(1);
  polling.pause();
  await jest.advanceTimersByTimeAsync(POLL_MS * 3);
  expect(poll).toHaveBeenCalledTimes(1);
  polling.stop();
});

it('backs off after failures up to a limit', () => {
  expect(pollDelay(0)).toBe(POLL_MS);
  expect(pollDelay(1)).toBe(POLL_MS * 2);
  expect(pollDelay(20)).toBe(30_000);
});
