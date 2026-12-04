export type AvailabilityResult = 'available' | 'taken' | 'unavailable';

export function checkUsernameAfterDelay(
  username: string,
  check: (username: string) => Promise<boolean>,
  publish: (result: AvailabilityResult) => void,
  delay = 350,
): () => void {
  let finished = false;
  let deadline: ReturnType<typeof setTimeout> | undefined;

  function complete(result: AvailabilityResult) {
    if (finished) return;
    finished = true;
    clearTimeout(deadline);
    publish(result);
  }

  const timer = setTimeout(async () => {
    deadline = setTimeout(() => complete('unavailable'), 5000);
    try {
      complete(await check(username) ? 'available' : 'taken');
    } catch {
      complete('unavailable');
    }
  }, delay);
  return () => {
    finished = true;
    clearTimeout(timer);
    clearTimeout(deadline);
  };
}
