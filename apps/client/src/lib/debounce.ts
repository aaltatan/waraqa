/** Trailing debounce with `flush()` to run a pending call now (e.g. before a window closes). */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  let pending: A | undefined;

  const run = () => {
    clearTimeout(timer);

    if (pending) {
      const args = pending;

      pending = undefined;

      fn(...args);
    }
  };

  const call = (...args: A) => {
    pending = args;

    clearTimeout(timer);

    timer = setTimeout(run, ms);
  };

  return Object.assign(call, { flush: run, cancel: () => clearTimeout(timer) });
}
