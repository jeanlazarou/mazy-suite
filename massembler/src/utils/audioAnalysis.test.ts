import { describe, expect, it } from 'vitest';
import { AnalysisRegion, analyseAudio, analyseMono, bestKey, keyName, levelRuns, mixDown } from './audioAnalysis';

const RATE = 22050;

/* ------------------------------------------------------------- signals */

/** Repeatable noise, so no test depends on luck. */
function noise(seed = 1) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

const silence = (seconds: number) => new Float32Array(Math.round(seconds * RATE));

/** Tones summed, each with a few harmonics so it sounds like an instrument. */
function tones(freqs: number[], seconds: number, amplitude = 0.3, harmonics = 3) {
  const out = silence(seconds);
  for (const freq of freqs) {
    for (let h = 1; h <= harmonics; h++) {
      const step = (2 * Math.PI * freq * h) / RATE;
      for (let i = 0; i < out.length; i++) out[i] += (amplitude / freqs.length / h) * Math.sin(step * i);
    }
  }
  return out;
}

/** Short noise bursts at the given times, as drum hits. */
function hits(times: number[], seconds: number, amplitude = 0.8, decay = 0.03, seed = 7) {
  const out = silence(seconds);
  const random = noise(seed);
  for (const time of times) {
    const from = Math.round(time * RATE);
    const length = Math.round(decay * 6 * RATE);
    for (let i = 0; i < length && from + i < out.length; i++) {
      out[from + i] += amplitude * random() * Math.exp(-i / (decay * RATE));
    }
  }
  return out;
}

const every = (interval: number, seconds: number, from = 0) =>
  Array.from({ length: Math.floor((seconds - from) / interval) }, (_, i) => from + i * interval);

function concat(...parts: Float32Array[]) {
  const out = new Float32Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function mix(...parts: Float32Array[]) {
  const out = new Float32Array(Math.max(...parts.map((p) => p.length)));
  for (const part of parts) for (let i = 0; i < part.length; i++) out[i] += part[i];
  return out;
}

const labels = (regions: AnalysisRegion[]) => regions.map((r) => r.label);

/** The region covering a time. */
const at = (regions: AnalysisRegion[], time: number) => regions.find((r) => time >= r.start && time < r.end);

const C = 261.63;
const semitones = (n: number) => C * 2 ** (n / 12);

/* --------------------------------------------------------------- tests */

describe('levelRuns', () => {
  it('turns equal neighbours into runs', () => {
    expect(levelRuns([1, 1, 2, 2, 2, 0], 1)).toEqual([
      { level: 1, first: 0, last: 1 },
      { level: 2, first: 2, last: 4 },
      { level: 0, first: 5, last: 5 },
    ]);
  });

  it('folds a short run into its longer neighbour, joining what then touches', () => {
    expect(levelRuns([1, 1, 1, 1, 2, 1, 1, 1, 3, 3, 3], 3)).toEqual([
      { level: 1, first: 0, last: 7 },
      { level: 3, first: 8, last: 10 },
    ]);
  });

  it('may ask a different length of each level', () => {
    const runs = levelRuns([3, 3, 3, 3, 0, 3, 3, 3, 3], (level) => (level === 0 ? 1 : 4));
    expect(runs.map((r) => r.level)).toEqual([3, 0, 3]);
  });

  it('keeps a single short run', () => {
    expect(levelRuns([5], 10)).toEqual([{ level: 5, first: 0, last: 0 }]);
  });
});

describe('mixDown', () => {
  it('averages the channels and halves 44.1 kHz', () => {
    const left = Float32Array.from([1, 1, 0, 0]);
    const right = Float32Array.from([0, 0, 1, 1]);
    const { samples, rate } = mixDown([left, right], 44100);
    expect(rate).toBe(22050);
    expect(Array.from(samples)).toEqual([0.5, 0.5]);
  });

  it('leaves 22.05 kHz mono alone', () => {
    const { samples, rate } = mixDown([Float32Array.from([0.25, -0.5])], 22050);
    expect(rate).toBe(22050);
    expect(Array.from(samples)).toEqual([0.25, -0.5]);
  });
});

describe('analyseMono', () => {
  it('copes with silence and with almost nothing', () => {
    const quiet = analyseMono(silence(10), RATE);
    expect(labels(quiet.layers.loudness)).toEqual(['Silent']);
    for (const id of ['sections', 'activity', 'tempo', 'texture', 'brightness', 'key'] as const) {
      expect(quiet.layers[id]).toEqual([]);
    }
    expect(quiet.beats).toEqual([]);

    expect(() => analyseMono(tones([440], 0.05), RATE)).not.toThrow();
    expect(analyseMono(new Float32Array(0), RATE).duration).toBe(0);
  });

  it('reads silent, quiet and loud stretches, with their edges', () => {
    const { layers } = analyseMono(concat(silence(3), tones([440], 5, 0.02), tones([440], 5, 0.4)), RATE);
    expect(labels(layers.loudness)).toEqual(['Silent', 'Quiet', 'Loud']);
    expect(layers.loudness[1].start).toBeCloseTo(3, 0);
    expect(layers.loudness[2].start).toBeCloseTo(8, 0);
    expect(layers.loudness[2].end).toBeCloseTo(13, 1);
  });

  it('finds the tempo of a click track, and its beats', () => {
    const { layers, beats } = analyseMono(hits(every(0.5, 30), 30), RATE);
    expect(labels(layers.tempo)).toEqual(['120 BPM']);
    const gaps = beats.slice(1).map((b, i) => b - beats[i]);
    expect(gaps.every((gap) => Math.abs(gap - 0.5) < 0.03)).toBe(true);
    // On the clicks themselves, not between them.
    expect(beats.every((b) => Math.abs(b - Math.round(b * 2) / 2) < 0.05)).toBe(true);
  });

  it('takes a groove on sixteenths at its beat, not at a dotted eighth', () => {
    // 92 BPM: hats on every sixteenth, a syncopated kick, the snare on two and four.
    const beat = 60 / 92;
    const sixteenth = beat / 4;
    const seconds = 40;
    const bar = (positions: number[]) =>
      every(4 * beat, seconds).flatMap((start) => positions.map((p) => start + p * sixteenth));
    const groove = mix(
      hits(every(sixteenth, seconds), seconds, 0.15, 0.01, 3),
      hits(bar([0, 3, 6, 10]), seconds, 0.9, 0.05, 5),
      hits(bar([4, 12]), seconds, 0.8, 0.04, 9)
    );
    const { layers } = analyseMono(groove, RATE);
    expect(layers.tempo).toHaveLength(1);
    expect(parseInt(layers.tempo[0].label, 10)).toBeGreaterThanOrEqual(90);
    expect(parseInt(layers.tempo[0].label, 10)).toBeLessThanOrEqual(94);
  });

  it('has no tempo where nothing keeps a beat', () => {
    const { layers, beats } = analyseMono(tones([C, semitones(4), semitones(7)], 20), RATE);
    expect(layers.tempo).toEqual([]);
    expect(beats).toEqual([]);
    // Nor any notes to count, beyond the chord itself.
    expect(layers.activity).toEqual([]);
  });

  it('tells sparse, steady and busy stretches apart', () => {
    const part = 12;
    const signal = concat(
      hits(every(1, part, 0.1), part),
      hits(every(0.25, part, 0.1), part),
      hits(every(0.125, part, 0.1), part)
    );
    const { layers } = analyseMono(signal, RATE);
    expect(at(layers.activity, 5)?.label).toBe('Sparse');
    expect(at(layers.activity, 18)?.label).toBe('Steady');
    expect(at(layers.activity, 31)?.label).toBe('Busy');
  });

  it('tells drum hits from held notes', () => {
    const signal = concat(hits(every(0.25, 10), 10), tones([C, semitones(4), semitones(7)], 10));
    const { layers } = analyseMono(signal, RATE);
    expect(labels(layers.texture)).toEqual(['Percussive', 'Tonal']);
    // Judged over two seconds, so the edge is only good to one.
    expect(Math.abs(layers.texture[1].start - 10)).toBeLessThan(1);
  });

  it('hears dark and bright against the rest of the file', () => {
    const signal = concat(tones([200], 8, 0.3, 1), tones([1000], 8, 0.3, 1), tones([5000], 8, 0.3, 1));
    const { layers } = analyseMono(signal, RATE);
    expect(labels(layers.brightness)).toEqual(['Dark', 'Medium', 'Bright']);
  });

  it('names the key of a chord progression', () => {
    const chord = (notes: number[]) => tones(notes.map(semitones), 4);
    // C major: I IV V I, twice.
    const major = [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]];
    const inC = [...major, ...major].map(chord);
    expect(labels(analyseMono(concat(...inC), RATE).layers.key)).toEqual(['C major']);

    // A minor: i iv V i, the E major chord bringing the G sharp.
    const minor = [[9, 12, 16], [14, 17, 21], [16, 20, 23], [9, 12, 16]];
    const inA = [...minor, ...minor].map(chord);
    expect(labels(analyseMono(concat(...inA), RATE).layers.key)).toEqual(['A minor']);
  });

  it('gives no key to drums alone', () => {
    const { layers } = analyseMono(hits(every(0.25, 30), 30), RATE);
    expect(layers.key).toEqual([]);
  });

  it('lets a part that comes back share its letter', () => {
    const verse = () => mix(tones([C, semitones(4), semitones(7)], 15, 0.3, 2), hits(every(0.5, 15), 15, 0.3));
    const chorus = () => mix(tones([semitones(6), semitones(10), semitones(13)], 15, 0.4, 6), hits(every(0.125, 15), 15, 0.4));
    const { layers } = analyseMono(concat(verse(), chorus(), verse()), RATE);
    expect(labels(layers.sections)).toEqual(['A', 'B', 'A']);
    expect(layers.sections[1].start).toBeCloseTo(15, -0.5);
    expect(layers.sections[0].detail).toBe('heard 2 times');
    expect(layers.sections[1].group).toBe(1);
  });

  it('reports its progress, ending at 1', () => {
    const progress: number[] = [];
    analyseMono(tones([440], 20), RATE, (f) => progress.push(f));
    expect(progress[progress.length - 1]).toBe(1);
    expect(progress.every((f, i) => i === 0 || f >= progress[i - 1])).toBe(true);
  });
});

describe('analyseAudio', () => {
  it('analyses the channels of a 44.1 kHz file in its own seconds', () => {
    const tone = tones([440], 4);
    const twice = new Float32Array(tone.length * 2);
    for (let i = 0; i < twice.length; i++) twice[i] = tone[i >> 1];
    expect(analyseAudio([twice, twice], 44100).duration).toBeCloseTo(4, 2);
  });
});

describe('keys', () => {
  it('names keys from 0-11 major and 12-23 minor', () => {
    expect(keyName(0)).toBe('C major');
    expect(keyName(9 + 12)).toBe('A minor');
    expect(keyName(8 + 12)).toBe('G♯ minor');
    expect(keyName(10)).toBe('B♭ major');
  });

  it('fits a C major scale to C major', () => {
    const scale = [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1];
    scale[0] = 2;
    scale[7] = 1.5;
    expect(keyName(bestKey(scale).key)).toBe('C major');
  });
});
