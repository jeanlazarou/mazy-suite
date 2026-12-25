/**
 * Talking to massembler_server, the optional helper that separates a song
 * into its instruments. Nothing here runs until the user has given its
 * address in the Layers panel.
 */
import type { ServerAnalysis } from './stemLayers';

export const DEFAULT_SERVER_URL = 'http://localhost:8770';
/** The server's `format` this app understands. */
const FORMAT = 1;
/** Long enough to answer the browser's own question about local addresses. */
const CHECK_TIMEOUT_MS = 30_000;

const URL_KEY = 'massembler.serverUrl';

export function loadServerUrl(): string {
  try {
    return localStorage.getItem(URL_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveServerUrl(url: string) {
  try {
    if (url) localStorage.setItem(URL_KEY, url);
    else localStorage.removeItem(URL_KEY);
  } catch {
    // storage unavailable: the address lasts as long as the editor is open
  }
}

/** An address as typed, made whole: `localhost:8770/` is fine. Null when it is none. */
export function normaliseServerUrl(typed: string): string | null {
  const text = typed.trim();
  // Chrome would take a space for part of the name.
  if (!text || /\s/.test(text)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `http://${text}`);
    return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/** Why the browser itself would refuse this address from a page at `pageOrigin`, if it would. */
export function blockedByBrowser(url: string, pageOrigin: string): string | null {
  if (!pageOrigin.startsWith('https:') || !url.startsWith('http:')) return null;
  const { hostname } = new URL(url);
  if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return null;
  return 'This page is on https, so the browser only allows an https server, or one on this computer (localhost)';
}

/** What stops this page from using the server, in words for the panel; null when all is well. */
export async function checkServer(url: string, pageOrigin: string): Promise<string | null> {
  const blocked = blockedByBrowser(url, pageOrigin);
  if (blocked) return blocked;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), CHECK_TIMEOUT_MS);
  try {
    const response = await fetch(`${url}/`, { signal: abort.signal });
    const about = await response.json();
    if (about?.service !== 'massembler_server') return 'Something else answers at this address';
    if (about.format !== FORMAT) return 'The server and this page are not of matching versions';
    if (!about.allowed) return `Start the server with --allow-origin ${pageOrigin}`;
    return null;
  } catch {
    return 'No answer: is the server started?';
  } finally {
    clearTimeout(timer);
  }
}

/** The JSON objects of a response, one per line, as they arrive. */
export async function* readLines(response: Response): AsyncGenerator<Record<string, unknown>> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = rest.split('\n');
    rest = done ? '' : lines.pop() ?? '';
    for (const line of lines) if (line.trim()) yield JSON.parse(line);
    if (done) return;
  }
}

export interface ServerProgress {
  stage: string;
  /** 0 to 1 within the stage. */
  progress: number;
}

/** Send a file's audio, and wait for what the server hears in it. */
export async function askServer(
  url: string,
  audio: Blob,
  onProgress: (progress: ServerProgress) => void
): Promise<ServerAnalysis> {
  const response = await fetch(`${url}/analyse`, { method: 'POST', body: audio });
  for await (const message of readLines(response)) {
    if (typeof message.error === 'string') throw new Error(message.error);
    if (message.result) return message.result as ServerAnalysis;
    onProgress(message as unknown as ServerProgress);
  }
  throw new Error('the server stopped before it was done');
}

const STAGES: Record<string, string> = {
  waiting: 'Waiting for another song',
  loading: 'Loading the models',
  separating: 'Separating',
  beats: 'Finding the beats',
};

/** One line on how far the server is. */
export function describeProgress({ stage, progress }: ServerProgress) {
  const name = STAGES[stage] ?? 'Working';
  return stage === 'separating' ? `${name}… ${Math.round(progress * 100)}%` : `${name}…`;
}
