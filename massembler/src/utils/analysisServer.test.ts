import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  askServer,
  blockedByBrowser,
  checkServer,
  describeProgress,
  loadServerUrl,
  normaliseServerUrl,
  readLines,
  saveServerUrl,
} from './analysisServer';

const PAGE = 'http://localhost:5173';
const about = { service: 'massembler_server', format: 1, allowed: true };

/** A response arriving in the given pieces. */
const inPieces = (...pieces: string[]) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const piece of pieces) controller.enqueue(new TextEncoder().encode(piece));
        controller.close();
      },
    })
  );

const answer = (respond: () => Response) => vi.stubGlobal('fetch', vi.fn(async () => respond()));

afterEach(() => vi.unstubAllGlobals());

describe('the address', () => {
  beforeEach(() => localStorage.clear());

  it('is none until the user gives one, and can be taken away', () => {
    expect(loadServerUrl()).toBe('');
    saveServerUrl('http://localhost:8770');
    expect(loadServerUrl()).toBe('http://localhost:8770');
    saveServerUrl('');
    expect(loadServerUrl()).toBe('');
  });

  it('may be typed loosely', () => {
    expect(normaliseServerUrl(' localhost:8770/ ')).toBe('http://localhost:8770');
    expect(normaliseServerUrl('https://music.example/ears/')).toBe('https://music.example/ears');
    expect(normaliseServerUrl('not an address')).toBeNull();
    expect(normaliseServerUrl('  ')).toBeNull();
  });

  it('cannot be plain http on another computer from an https page', () => {
    expect(blockedByBrowser('http://192.168.1.20:8770', 'https://site.example')).toMatch(/https/);
    expect(blockedByBrowser('http://localhost:8770', 'https://site.example')).toBeNull();
    expect(blockedByBrowser('https://192.168.1.20', 'https://site.example')).toBeNull();
    expect(blockedByBrowser('http://192.168.1.20:8770', 'http://192.168.1.5')).toBeNull();
  });
});

describe('checkServer', () => {
  it('says what is wrong, or nothing', async () => {
    answer(() => Response.json(about));
    expect(await checkServer('http://localhost:8770', PAGE)).toBeNull();
    answer(() => Response.json({ ...about, allowed: false }));
    expect(await checkServer('http://localhost:8770', PAGE)).toBe(`Start the server with --allow-origin ${PAGE}`);
    answer(() => Response.json({ ...about, format: 2 }));
    expect(await checkServer('http://localhost:8770', PAGE)).toMatch(/versions/);
    answer(() => Response.json({ hello: 'world' }));
    expect(await checkServer('http://localhost:8770', PAGE)).toMatch(/Something else/);
    answer(() => {
      throw new TypeError('Failed to fetch');
    });
    expect(await checkServer('http://localhost:8770', PAGE)).toMatch(/started/);
  });
});

describe('askServer', () => {
  it('reads lines however they are cut', async () => {
    const lines = [];
    for await (const line of readLines(inPieces('{"a":1}\n{"b"', ':"é', '"}\n', '{"c":3}'))) lines.push(line);
    expect(lines).toEqual([{ a: 1 }, { b: 'é' }, { c: 3 }]);
  });

  it('reports progress, then gives the result', async () => {
    answer(() => inPieces('{"stage":"separating","progress":0.5}\n', '{"result":{"duration":3}}\n'));
    const progress: string[] = [];
    const result = await askServer('http://localhost:8770', new Blob(), (p) => progress.push(describeProgress(p)));
    expect(result.duration).toBe(3);
    expect(progress).toEqual(['Separating… 50%']);
  });

  it('fails when the server says so, or stops half-way', async () => {
    answer(() => inPieces('{"error":"it broke"}\n'));
    await expect(askServer('x', new Blob(), () => {})).rejects.toThrow('it broke');
    answer(() => inPieces('{"stage":"beats","progress":0}\n'));
    await expect(askServer('x', new Blob(), () => {})).rejects.toThrow('stopped');
  });
});
