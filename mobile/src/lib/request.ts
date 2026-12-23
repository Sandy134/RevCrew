const TIMEOUT_MS = 15_000;

/** Weak signal can leave a request hanging forever, so give up after a while. */
export async function withTimeout<T>(request: (signal: AbortSignal) => PromiseLike<T>, ms = TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('Timed out'));
      controller.abort();
    }, ms);
  });
  try {
    return await Promise.race([request(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
