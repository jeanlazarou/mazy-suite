import { describe, expect, it } from 'vitest';
import { gatherLanes } from './laneData';
import { ServerAnalysis, stemRegions, tempoFromBeats } from './stemLayers';

const HOP = 0.05;
/** A curve from [seconds, dB] stretches. */
const curve = (...parts: [number, number][]) =>
  parts.flatMap(([seconds, db]) => new Array<number>(Math.round(seconds / HOP)).fill(db));

const analysis = (stems: Partial<ServerAnalysis['stems']>, beats: number[] = []): ServerAnalysis => ({
  duration: 60,
  hop: HOP,
  stems: { vocals: [], drums: [], bass: [], other: [], ...stems },
  beats,
  downbeats: beats.filter((_, i) => i % 4 === 0),
});

const spans = (regions: { start: number; end: number }[]) =>
  regions.map((r) => [Number(r.start.toFixed(2)), Number(r.end.toFixed(2))]);

describe('stemRegions', () => {
  it('finds where a stem plays', () => {
    const song = analysis({ vocals: curve([10, -70], [20, -18], [5, -70], [15, -20], [10, -70]) });
    const regions = stemRegions('vocals', song);
    expect(spans(regions)).toEqual([[10, 30], [35, 50]]);
    expect(regions[0].label).toBe('Vocals');
  });

  it('keeps a breath inside the phrase, but not a longer rest', () => {
    const song = analysis({ vocals: curve([5, -18], [0.8, -70], [5, -18], [1.5, -70], [5, -18]) });
    expect(spans(stemRegions('vocals', song))).toEqual([[0, 10.8], [12.3, 17.3]]);
  });

  it('holds the hits of a drum part together', () => {
    const beat: [number, number][] = [[0.1, -12], [0.4, -60]];
    const song = analysis({ drums: curve(...Array.from({ length: 20 }, () => beat).flat(), [5, -80]) });
    expect(spans(stemRegions('drums', song))).toEqual([[0, 9.6]]);
  });

  it('leaves out specks, and what is far below the loud parts', () => {
    const song = analysis({ vocals: curve([5, -70], [0.2, -18], [5, -70], [10, -18], [10, -45], [5, -70]) });
    expect(spans(stemRegions('vocals', song))).toEqual([[10.2, 20.2]]);
  });

  it('finds no vocals in an instrumental, whose vocal stem only holds traces', () => {
    const song = analysis({ vocals: curve([20, -75], [5, -52], [35, -75]), other: curve([60, -15]) });
    expect(stemRegions('vocals', song)).toEqual([]);
    expect(stemRegions('other', song)).toHaveLength(1);
  });

  it('shades a soft part lighter', () => {
    const [soft, loud] = stemRegions('vocals', analysis({ vocals: curve([10, -30], [5, -70], [30, -18]) }));
    expect(soft.level).toBeLessThan(loud.level);
    expect(soft.detail).toBe('12 dB below their loudest');
    expect(loud.detail).toBe('at their loudest');
  });

  it('copes with an empty answer', () => {
    expect(stemRegions('bass', analysis({}))).toEqual([]);
  });
});

describe('tempoFromBeats', () => {
  /** Beats on the 20 ms frames the tracker works in. */
  const beats = (bpm: number, count: number, from = 0) =>
    Array.from({ length: count }, (_, i) => Math.round((from + (i * 60) / bpm) * 50) / 50);

  it('reads a steady tempo through the frames', () => {
    expect(tempoFromBeats(beats(92, 100)).map((r) => r.label)).toEqual(['92 BPM']);
  });

  it('follows a change of tempo, not a slip of a few beats', () => {
    const slow = beats(80, 40);
    const fast = beats(120, 40, slow[39] + 0.5);
    expect(tempoFromBeats([...slow, ...fast]).map((r) => r.label)).toEqual(['80 BPM', '120 BPM']);

    const slipped = beats(100, 60).map((t, i) => (i >= 30 && i < 34 ? t + 0.3 : t));
    expect(tempoFromBeats(slipped).map((r) => r.label)).toEqual(['100 BPM']);
  });

  it('says nothing of a handful of beats', () => {
    expect(tempoFromBeats(beats(100, 5))).toEqual([]);
  });
});

describe('gatherLanes', () => {
  const own = {
    duration: 60,
    layers: {
      sections: [], loudness: [], activity: [], texture: [], brightness: [], key: [],
      tempo: [{ start: 0, end: 60, label: '61 BPM', level: 1 }],
    },
    beats: [1, 2],
  };
  const beats = Array.from({ length: 40 }, (_, i) => i * 0.5);

  it("has no lane for the server's layers until it has answered", () => {
    expect(gatherLanes(own, null).regions.vocals).toBeUndefined();
    expect(gatherLanes(own, null).regions.sections).toEqual([]);
    expect(gatherLanes(null, analysis({})).regions.sections).toBeUndefined();
  });

  it("prefers the server's beats, unless it found none", () => {
    const better = gatherLanes(own, analysis({}, beats));
    expect(better.regions.tempo?.[0].label).toBe('120 BPM');
    expect(better.downbeats.slice(0, 2)).toEqual([0, 2]);
    expect(gatherLanes(own, analysis({})).beats).toEqual([1, 2]);
  });
});
