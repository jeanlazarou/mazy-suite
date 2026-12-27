/**
 * Asking a server for many files without being turned away
 */

const RETRY_WAITS = [1000, 2000, 4000, 8000];
let pausedUntil = 0;

/**
 * fetch, except that a server answering "too many requests" is asked again
 * later, by every request at once. Rejects when the file isn't there.
 */
export async function fetchPatiently(url: string, signal?: AbortSignal, waits = RETRY_WAITS): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    while (pausedUntil > Date.now()) {
      const wait = pausedUntil - Date.now();
      await new Promise(resolve => setTimeout(resolve, wait));
    }

    const response = await fetch(url, { signal });
    if (response.ok) return response;

    if ((response.status !== 429 && response.status !== 503) || attempt >= waits.length) {
      throw new Error(`${url} answered ${response.status}`);
    }
    pausedUntil = Math.max(pausedUntil, Date.now() + waits[attempt]);
  }
}

/** Runs `work` on every item, at most `limit` at a time; results in order */
export async function mapLimit<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
