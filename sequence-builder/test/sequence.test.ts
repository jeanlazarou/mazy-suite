import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchPatiently, mapLimit } from '../src/fetching';
import { deleteSequence, freeName, isSequenceSaved, listSequences, saveSequence } from '../src/savedSequences';
import SequencePlayer, { trackVolume } from '../src/SequencePlayer';
import { wheelSteps } from '../src/wheel';

afterEach(() => vi.unstubAllGlobals());

describe('saved sequences', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v)
    });
  });

  it('never suggests a name already used', () => {
    expect(freeName(listSequences('a'))).toBe('Sequence 1');
    saveSequence('a', 'Sequence 1', ['x']);
    saveSequence('a', 'Sequence 2', ['y']);
    deleteSequence('a', 'Sequence 1');
    expect(freeName(listSequences('a'))).toBe('Sequence 3');
  });

  it('knows a sequence by its tracks and their order', () => {
    saveSequence('a', 'Mine', ['x', 'y']);
    expect(isSequenceSaved('a', ['x', 'y'])).toBe(true);
    expect(isSequenceSaved('a', ['y', 'x'])).toBe(false);
    expect(isSequenceSaved('b', ['x', 'y'])).toBe(false);
  });
});

describe('playing', () => {
  /** A player whose loader notes what it plays; `missing` tracks can't be loaded */
  const fakePlayer = (missing: string[]) => {
    vi.stubGlobal('window', { AudioContext: class {} });
    const player = new SequencePlayer();
    const heard: string[] = [];
    (player as any).loader = {
      loadSegments: async (url: string) => {
        if (missing.includes(url)) throw new Error('missing');
        return { start: 'start', end: 'end' };
      },
      play: async (_buffer: unknown, url: string, segment: string) => { heard.push(`${url} ${segment}`); }
    };
    return { player, heard };
  };

  it('replays the whole sequence', async () => {
    const { player, heard } = fakePlayer([]);
    await player.playSequence(['A', 'B', 'C'], () => {});
    expect(heard).toEqual(['A end', 'B start', 'B end', 'C start']);
  });

  it('passes over a track that can not be loaded', async () => {
    const { player, heard } = fakePlayer(['B']);
    await player.playSequence(['A', 'B', 'C', 'D'], () => {});
    expect(heard).toEqual(['A end', 'C start', 'C end', 'D start']);
    heard.length = 0;
    await player.playTransition('B', 'C');
    await player.playTransitionsFrom('A', ['B', 'C'], () => {});
    expect(heard).toEqual(['C start', 'A end', 'C start']);
  });

  it('applies the volume the album gives, a number or a string', () => {
    expect([85, '89', undefined, 'loud', 120].map(trackVolume)).toEqual([0.85, 0.89, 1, 1, 1]);
  });
});

describe('the dial under a wheel', () => {
  const steps = (moves: [number, number, number?][], every = 16) => {
    const toSteps = wheelSteps();
    return moves.reduce((sum, [deltaX, deltaY, deltaMode = 0], i) =>
      sum + toSteps({ deltaX, deltaY, deltaMode, timeStamp: 1000 + i * every }), 0);
  };

  it('moves one step for each notch of a mouse', () => {
    expect(steps([[0, -100], [0, -100], [0, -100]])).toBe(3);
    expect(steps([[0, 4], [0, 4]], 300)).toBe(-2);
    expect(steps([[0, 3, 1], [0, 3, 1]])).toBe(-2);
  });

  it('adds up the small moves of a trackpad, and ignores sideways ones', () => {
    expect(steps(Array(12).fill([0, -3]))).toBe(1);
    expect(steps(Array(51).fill([0, -5]))).toBe(6);
    expect(steps([[40, 0], [40, 3]])).toBe(0);
  });
});

describe('asking the server', () => {
  const answers = (...list: number[]) => {
    const fetch = vi.fn(async () => new Response('here', { status: list.length > 1 ? list.shift()! : list[0] }));
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('asks a busy server again, then gives up; a missing file only once', async () => {
    const busy = answers(429, 503, 200);
    expect(await (await fetchPatiently('x', undefined, [5, 5])).text()).toBe('here');
    expect(busy).toHaveBeenCalledTimes(3);
    answers(429);
    await expect(fetchPatiently('x', undefined, [5])).rejects.toThrow('429');
    const missing = answers(404);
    await expect(fetchPatiently('x')).rejects.toThrow('404');
    expect(missing).toHaveBeenCalledTimes(1);
  });

  it('runs a few at a time and keeps the order', async () => {
    let running = 0, most = 0;
    const result = await mapLimit([5, 1, 4, 2], 2, async n => {
      most = Math.max(most, ++running);
      await new Promise(resolve => setTimeout(resolve, n));
      running--;
      return n * 10;
    });
    expect(result).toEqual([50, 10, 40, 20]);
    expect(most).toBe(2);
  });
});
