/**
 * Listening to an audio file in the browser, to help find the parts worth
 * making clips of. Pure maths on samples, without Web Audio, so it runs in a
 * worker and in the tests alike.
 *
 * Each layer cuts the file into regions that share a label: loud or quiet, a
 * tempo, a key, a section letter. Short regions are folded into their
 * neighbours, so a layer reads as a few stretches rather than flicker.
 */

export type LayerId =
  | 'sections'
  | 'loudness'
  | 'activity'
  | 'tempo'
  | 'texture'
  | 'brightness'
  | 'key';

export interface AnalysisRegion {
  /** Seconds into the file. */
  start: number;
  end: number;
  label: string;
  /** Said on hover, after the label. */
  detail?: string;
  /** 0 to 1: how strongly the region is shaded. */
  level: number;
  /** Regions sharing a group share a colour: the sections' letters. */
  group?: number;
}

export interface AudioAnalysis {
  duration: number;
  layers: Record<LayerId, AnalysisRegion[]>;
  /** Beat times in seconds, from the tempo layer. */
  beats: number[];
}

/** Analysis runs near this rate: plenty for what it listens for. */
const TARGET_RATE = 22050;
/** Most features: ~93 ms windows every ~23 ms. */
const FRAME = 2048;
const HOP = 512;
/** Keys need finer pitch: ~370 ms windows every ~186 ms. */
const CHROMA_FRAME = 8192;
const CHROMA_HOP = 4096;
/** Sections compare blocks of 32 hops (~0.74 s), four chroma hops each... */
const BLOCK_HOPS = 32;
/** ...or longer ones in a long file, so it never needs more than this many. */
const MAX_BLOCKS = 1500;

const BANDS = 12;
const LOWEST_BAND_HZ = 60;
const HIGHEST_BAND_HZ = 8000;

/** Below the loudest part by this much, or below the floor, counts as silence. */
const SILENCE_BELOW_DB = 40;
const SILENCE_FLOOR_DB = -70;
/** A rise smaller than this share of the spectrum is a held note rippling, not a new one. */
const MIN_RISE = 0.03;

type Progress = (fraction: number) => void;

/* ------------------------------------------------------------- entry points */

/**
 * The file's channels mixed to mono and brought down near the analysis rate,
 * by a whole factor so the maths stays simple.
 */
export function mixDown(channels: Float32Array[], sampleRate: number) {
  const factor = Math.max(1, Math.floor(sampleRate / TARGET_RATE));
  const length = channels.length ? Math.floor(channels[0].length / factor) : 0;
  const samples = new Float32Array(length);
  const scale = 1 / (factor * Math.max(1, channels.length));
  for (const data of channels) {
    for (let i = 0; i < length; i++) {
      let sum = 0;
      const from = i * factor;
      for (let j = 0; j < factor; j++) sum += data[from + j];
      samples[i] += sum * scale;
    }
  }
  return { samples, rate: sampleRate / factor };
}

export function analyseAudio(channels: Float32Array[], sampleRate: number, onProgress?: Progress) {
  const { samples, rate } = mixDown(channels, sampleRate);
  return analyseMono(samples, rate, onProgress);
}

/** Every layer of a mono signal, as mixDown gives it. */
export function analyseMono(samples: Float32Array, rate: number, onProgress: Progress = () => {}): AudioAnalysis {
  const duration = samples.length / rate;
  const spectral = spectralPass(samples, rate, (f) => onProgress(f * 0.55));
  const chroma = chromaPass(samples, rate, (f) => onProgress(0.55 + f * 0.15));
  const percussive = percussiveShare(spectral, (f) => onProgress(0.7 + f * 0.2));

  const loud = loudnessCurve(spectral);
  const tempo = tempoLayer(spectral, loud, duration);
  const layers: Record<LayerId, AnalysisRegion[]> = {
    sections: sectionsLayer(spectral, chroma, loud, duration),
    loudness: loudnessLayer(spectral, loud, duration),
    activity: activityLayer(spectral, loud, duration),
    tempo: tempo.regions,
    texture: textureLayer(spectral, percussive, loud, duration),
    brightness: brightnessLayer(spectral, loud, duration),
    key: keyLayer(chroma, spectral, percussive, duration),
  };
  onProgress(1);
  return { duration, layers, beats: tempo.beats };
}

/* ------------------------------------------------------------------ runs */

export interface Run {
  level: number;
  first: number;
  last: number;
}

const runLength = (run: Run) => run.last - run.first + 1;

/**
 * Consecutive equal levels as runs, then every run shorter than `minLength`
 * (which may depend on the level) folded into a neighbour - the longer one -
 * shortest first.
 */
export function levelRuns(levels: ArrayLike<number>, minLength: number | ((level: number) => number)): Run[] {
  const minimum = typeof minLength === 'number' ? () => minLength : minLength;
  const runs: Run[] = [];
  for (let i = 0; i < levels.length; i++) {
    const tail = runs[runs.length - 1];
    if (tail && tail.level === levels[i]) tail.last = i;
    else runs.push({ level: levels[i], first: i, last: i });
  }

  while (runs.length > 1) {
    let shortest = -1;
    for (let r = 0; r < runs.length; r++) {
      const length = runLength(runs[r]);
      if (length < minimum(runs[r].level) && (shortest < 0 || length < runLength(runs[shortest]))) shortest = r;
    }
    if (shortest < 0) break;

    const before = runs[shortest - 1];
    const after = runs[shortest + 1];
    const intoBefore = !after || (before && runLength(before) >= runLength(after));
    if (intoBefore) before.last = runs[shortest].last;
    else after.first = runs[shortest].first;
    runs.splice(shortest, 1);

    // The neighbours either side may now touch with the same level.
    const at = intoBefore ? shortest - 1 : shortest;
    for (const i of [at, at - 1]) {
      if (i >= 0 && i + 1 < runs.length && runs[i].level === runs[i + 1].level) {
        runs[i].last = runs[i + 1].last;
        runs.splice(i + 1, 1);
      }
    }
  }
  return runs;
}

/** Evenly spaced measurements: item i is centred `offset + i * hop` seconds in. */
interface Grid {
  offset: number;
  hop: number;
  count: number;
}

/** Where the boundary before item i falls, the first and last reaching the file's ends. */
function edgeAt(grid: Grid, i: number, duration: number) {
  if (i <= 0) return 0;
  if (i >= grid.count) return duration;
  return Math.max(0, Math.min(duration, grid.offset + (i - 0.5) * grid.hop));
}

/** Runs as regions; a level below zero, or a null from `make`, leaves a gap. */
function toRegions(
  runs: Run[],
  grid: Grid,
  duration: number,
  make: (run: Run) => Omit<AnalysisRegion, 'start' | 'end'> | null
): AnalysisRegion[] {
  const regions: AnalysisRegion[] = [];
  for (const run of runs) {
    if (run.level < 0) continue;
    const body = make(run);
    if (!body) continue;
    const start = edgeAt(grid, run.first, duration);
    const end = edgeAt(grid, run.last + 1, duration);
    if (end - start > 0.05) regions.push({ start, end, ...body });
  }
  return regions;
}

/* ------------------------------------------------------------- spectra */

function makeFft(n: number) {
  const bits = Math.round(Math.log2(n));
  const reverse = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0, x = i; b < bits; b++, x >>= 1) r = (r << 1) | (x & 1);
    reverse[i] = r;
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = -Math.sin((2 * Math.PI * i) / n);
  }

  return (re: Float64Array, im: Float64Array) => {
    for (let i = 0; i < n; i++) {
      const j = reverse[i];
      if (j > i) {
        let t = re[i];
        re[i] = re[j];
        re[j] = t;
        t = im[i];
        im[i] = im[j];
        im[j] = t;
      }
    }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2;
      const step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0; k < half; k++) {
          const c = cos[k * step];
          const s = sin[k * step];
          const a = start + k;
          const b = a + half;
          const tr = re[b] * c - im[b] * s;
          const ti = re[b] * s + im[b] * c;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  };
}

function hann(n: number) {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

const frameCount = (length: number, frame: number, hop: number) =>
  length === 0 ? 0 : length < frame ? 1 : Math.floor((length - frame) / hop) + 1;

/** Each frame's spectrum, windowed, with the magnitudes scaled so a full-scale sine reads 1. */
function forEachSpectrum(
  samples: Float32Array,
  frame: number,
  hop: number,
  onProgress: Progress,
  visit: (index: number, re: Float64Array, im: Float64Array, energy: number) => void
) {
  const count = frameCount(samples.length, frame, hop);
  const window = hann(frame);
  const fft = makeFft(frame);
  const re = new Float64Array(frame);
  const im = new Float64Array(frame);
  for (let f = 0; f < count; f++) {
    const offset = f * hop;
    let energy = 0;
    for (let i = 0; i < frame; i++) {
      const s = offset + i < samples.length ? samples[offset + i] : 0;
      energy += s * s;
      re[i] = s * window[i];
      im[i] = 0;
    }
    fft(re, im);
    visit(f, re, im, energy);
    if (f % 256 === 255) onProgress(f / count);
  }
  return count;
}

interface Spectral {
  rate: number;
  count: number;
  /** Frame i is centred `offset + i * hop` seconds in. */
  grid: Grid;
  rms: Float64Array;
  /** How much the spectrum rose since the frame before: high on note starts and hits. */
  flux: Float64Array;
  /** The whole compressed spectrum the flux is a rise of, to tell a hit from a ripple. */
  fullness: Float64Array;
  /** The spectrum's centre of mass, in Hz: low for dark sounds, high for bright ones. */
  centroid: Float64Array;
  /** Power in BANDS log-spaced bands, frame after frame: a rough timbre. */
  bands: Float64Array;
  /** Magnitudes pooled two frames by two bins, below 10 kHz, to split hits from held notes. */
  pooled: Float32Array;
  pooledFrames: number;
  pooledBins: number;
}

function spectralPass(samples: Float32Array, rate: number, onProgress: Progress): Spectral {
  const bins = FRAME / 2;
  const binHz = rate / FRAME;
  const scale = 4 / FRAME;

  const bandOf = new Int8Array(bins).fill(-1);
  const lowLog = Math.log(LOWEST_BAND_HZ);
  const bandWidth = (Math.log(HIGHEST_BAND_HZ) - lowLog) / BANDS;
  for (let k = 1; k < bins; k++) {
    const band = Math.floor((Math.log(k * binHz) - lowLog) / bandWidth);
    if (band >= 0 && band < BANDS) bandOf[k] = band;
  }

  const count = frameCount(samples.length, FRAME, HOP);
  const rms = new Float64Array(count);
  const flux = new Float64Array(count);
  const fullness = new Float64Array(count);
  const centroid = new Float64Array(count);
  const bands = new Float64Array(count * BANDS);
  const pooledBins = Math.min(bins >> 1, Math.floor(Math.round(10000 / binHz) / 2));
  const pooledFrames = Math.ceil(count / 2);
  const pooled = new Float32Array(pooledFrames * pooledBins);

  let previous = new Float64Array(bins);
  let current = new Float64Array(bins);
  forEachSpectrum(samples, FRAME, HOP, onProgress, (f, re, im, energy) => {
    rms[f] = Math.sqrt(energy / FRAME);
    let rise = 0;
    let full = 0;
    let weighted = 0;
    let total = 0;
    const row = (f >> 1) * pooledBins;
    for (let k = 1; k < bins; k++) {
      const magnitude = Math.sqrt(re[k] * re[k] + im[k] * im[k]) * scale;
      const compressed = Math.log1p(100 * magnitude);
      current[k] = compressed;
      full += compressed;
      if (f > 0 && compressed > previous[k]) rise += compressed - previous[k];
      weighted += magnitude * k;
      total += magnitude;
      if (bandOf[k] >= 0) bands[f * BANDS + bandOf[k]] += magnitude * magnitude;
      const pooledBin = (k - 1) >> 1;
      if (pooledBin < pooledBins) pooled[row + pooledBin] += magnitude * 0.25;
    }
    flux[f] = rise;
    fullness[f] = full;
    centroid[f] = total > 1e-9 ? (weighted / total) * binHz : NaN;
    [previous, current] = [current, previous];
  });

  return {
    rate,
    count,
    grid: { offset: FRAME / 2 / rate, hop: HOP / rate, count },
    rms,
    flux,
    fullness,
    centroid,
    bands,
    pooled,
    pooledFrames,
    pooledBins,
  };
}

interface Chroma {
  count: number;
  grid: Grid;
  /** Twelve pitch classes per frame, C first. */
  values: Float64Array;
}

function chromaPass(samples: Float32Array, rate: number, onProgress: Progress): Chroma {
  const binHz = rate / CHROMA_FRAME;
  const low = Math.ceil(55 / binHz);
  const high = Math.min(CHROMA_FRAME / 2 - 1, Math.floor(2000 / binHz));
  const width = high - low + 1;
  const classOf = new Int8Array(width);
  for (let j = 0; j < width; j++) {
    const midi = Math.round(69 + 12 * Math.log2(((low + j) * binHz) / 440));
    classOf[j] = ((midi % 12) + 12) % 12;
  }

  const count = frameCount(samples.length, CHROMA_FRAME, CHROMA_HOP);
  const magnitudes = new Float32Array(count * width);
  const scale = 4 / CHROMA_FRAME;
  forEachSpectrum(samples, CHROMA_FRAME, CHROMA_HOP, (f) => onProgress(f * 0.8), (f, re, im) => {
    for (let j = 0; j < width; j++) {
      const k = low + j;
      magnitudes[f * width + j] = Math.sqrt(re[k] * re[k] + im[k] * im[k]) * scale;
    }
  });

  // Held notes only: each bin's median over neighbouring frames drops the
  // hits, and only the spectrum's peaks count, not the noise between them.
  const values = new Float64Array(count * 12);
  const reach = 2;
  const scratch = new Float64Array(2 * reach + 1);
  const held = new Float64Array(width);
  for (let f = 0; f < count; f++) {
    for (let j = 0; j < width; j++) {
      let n = 0;
      for (let g = Math.max(0, f - reach); g <= Math.min(count - 1, f + reach); g++) scratch[n++] = magnitudes[g * width + j];
      held[j] = median(scratch, n);
    }
    for (let j = 1; j < width - 1; j++) {
      if (held[j] > held[j - 1] && held[j] >= held[j + 1]) values[f * 12 + classOf[j]] += held[j];
    }
  }
  onProgress(1);
  return {
    count,
    grid: { offset: CHROMA_FRAME / 2 / rate, hop: CHROMA_HOP / rate, count },
    values,
  };
}

/* --------------------------------------------------------------- helpers */

/** Moving average over 2·radius+1 items, skipping NaN; NaN where none are left. */
function smooth(values: ArrayLike<number>, radius: number) {
  const n = values.length;
  const sums = new Float64Array(n + 1);
  const counts = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const ok = !Number.isNaN(values[i]);
    sums[i + 1] = sums[i] + (ok ? values[i] : 0);
    counts[i + 1] = counts[i] + (ok ? 1 : 0);
  }
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - radius);
    const hi = Math.min(n, i + radius + 1);
    const count = counts[hi] - counts[lo];
    out[i] = count > 0 ? (sums[hi] - sums[lo]) / count : NaN;
  }
  return out;
}

/** Middle value of the first `count` items of `scratch` (which it reorders). */
function median(scratch: Float64Array, count: number) {
  for (let i = 1; i < count; i++) {
    const value = scratch[i];
    let j = i - 1;
    while (j >= 0 && scratch[j] > value) {
      scratch[j + 1] = scratch[j];
      j--;
    }
    scratch[j + 1] = value;
  }
  return scratch[count >> 1];
}

function runningMedian(values: Float64Array, radius: number) {
  const scratch = new Float64Array(2 * radius + 1);
  return values.map((_, i) => {
    let count = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) scratch[count++] = values[j];
    return median(scratch, count);
  });
}

function meanOf(values: ArrayLike<number>, first: number, last: number) {
  let sum = 0;
  let count = 0;
  for (let i = first; i <= last; i++) {
    if (Number.isNaN(values[i])) continue;
    sum += values[i];
    count++;
  }
  return count ? sum / count : NaN;
}

export function quantile(values: ArrayLike<number>, q: number) {
  const sorted = Array.from(values)
    .filter((v) => !Number.isNaN(v))
    .sort((a, b) => a - b);
  if (!sorted.length) return NaN;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

/** Frames needed to cover `seconds` at least once. */
const framesFor = (seconds: number, grid: Grid) => Math.max(1, Math.round(seconds / grid.hop));

const formatHz = (hz: number) => (hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`);

/* -------------------------------------------------------------- loudness */

interface Loudness {
  /** Level of each spectral frame in dBFS, smoothed. */
  db: Float64Array;
  /** The level the file's loud parts reach, ignoring the odd peak. */
  loudest: number;
  silent: Uint8Array;
}

function loudnessCurve(spectral: Spectral): Loudness {
  const power = Array.from(spectral.rms, (r) => r * r);
  const smoothed = smooth(power, framesFor(0.2, spectral.grid));
  const db = smoothed.map((p) => 10 * Math.log10(p + 1e-12));
  let peak = -Infinity;
  for (const value of db) if (value > peak) peak = value;
  const floor = Math.max(peak - SILENCE_BELOW_DB, SILENCE_FLOOR_DB);
  const silent = Uint8Array.from(db, (value) => (value < floor ? 1 : 0));
  const loudest = quantile(db.filter((_, i) => !silent[i]), 0.95);
  return { db, loudest, silent };
}

const LOUDNESS_LABELS = ['Silent', 'Quiet', 'Medium', 'Loud'];
const LOUDNESS_SHADES = [0.12, 0.4, 0.7, 1];

function loudnessLayer(spectral: Spectral, loud: Loudness, duration: number) {
  // A median, unlike an average, keeps a sudden change where it happens.
  const db = runningMedian(loud.db, framesFor(1, spectral.grid));
  const levels = Array.from(db, (value, i) =>
    loud.silent[i] ? 0 : value < loud.loudest - 10 ? 1 : value < loud.loudest - 4 ? 2 : 3
  );
  // Silences may be short: they are where cuts go.
  const silence = framesFor(0.5, spectral.grid);
  const sound = framesFor(2.5, spectral.grid);
  const runs = levelRuns(levels, (level) => (level === 0 ? silence : sound));
  return toRegions(runs, spectral.grid, duration, (run) => {
    const below = Math.round(loud.loudest - meanOf(loud.db, run.first, run.last));
    return {
      label: LOUDNESS_LABELS[run.level],
      detail: run.level === 0 ? undefined : below <= 1 ? 'the loudest part' : `${below} dB below the loudest part`,
      level: LOUDNESS_SHADES[run.level],
    };
  });
}

/* -------------------------------------------------------------- activity */

/** Note starts and hits: peaks of the flux standing clear of its surroundings. */
function onsetFrames(spectral: Spectral, loud: Loudness) {
  const { flux } = spectral;
  const n = flux.length;
  const sounding = Array.from(flux).filter((_, i) => !loud.silent[i]);
  const typical = sounding.reduce((a, b) => a + b, 0) / Math.max(1, sounding.length) || 1;
  const average = smooth(flux, 8);
  const onsets: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    if (loud.silent[i]) continue;
    let isPeak = true;
    for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3) && isPeak; j++) {
      if (flux[j] > flux[i]) isPeak = false;
    }
    if (!isPeak || flux[i] < average[i] + Math.max(0.4 * typical, MIN_RISE * spectral.fullness[i])) continue;
    if (onsets.length && i - onsets[onsets.length - 1] < 3) continue;
    onsets.push(i);
  }
  return onsets;
}

const ACTIVITY_LABELS = ['Sparse', 'Steady', 'Busy'];
const ACTIVITY_SHADES = [0.35, 0.65, 1];
/** Against the file's usual rate: below it by this share is sparse, above it busy. */
const ACTIVITY_STEP = 0.3;

function activityLayer(spectral: Spectral, loud: Loudness, duration: number) {
  const n = spectral.count;
  const marks = new Float64Array(n);
  for (const i of onsetFrames(spectral, loud)) marks[i] = 1;
  const perSecond = smooth(marks, framesFor(2, spectral.grid)).map((share) => share / spectral.grid.hop);
  const usual = quantile(perSecond.filter((rate) => rate > 0), 0.5);
  if (Number.isNaN(usual)) return [];
  const levels = Array.from(perSecond, (rate, i) =>
    loud.silent[i] ? -1 : rate < usual * (1 - ACTIVITY_STEP) ? 0 : rate > usual * (1 + ACTIVITY_STEP) ? 2 : 1
  );
  const runs = levelRuns(levels, framesFor(4, spectral.grid));
  return toRegions(runs, spectral.grid, duration, (run) => ({
    label: ACTIVITY_LABELS[run.level],
    detail: `${meanOf(perSecond, run.first, run.last).toFixed(1)} notes or hits a second`,
    level: ACTIVITY_SHADES[run.level],
  }));
}

/* ----------------------------------------------------------------- tempo */

const MIN_BPM = 50;
const MAX_BPM = 220;
const TEMPO_WINDOW_S = 8;
const TEMPO_STEP_S = 2;
/** A window whose beat fits less than this has no tempo. */
const MIN_BEAT_FIT = 0.25;

/** Each beat period's preference, in octaves away from `centre` BPM. */
const tempoWeight = (bpm: number, centre: number, octaves: number) =>
  Math.exp(-0.5 * (Math.log2(bpm / centre) / octaves) ** 2);

function acfAt(acf: Float64Array, lag: number) {
  const i = Math.floor(lag);
  if (i + 1 >= acf.length) return 0;
  const f = lag - i;
  return acf[i] * (1 - f) + acf[i + 1] * f;
}

/**
 * How well a beat period fits, 0 to 1, counting its half and its multiples:
 * beats split in two and group in twos and fours. On a grid of sixteenths
 * every multiple of a sixteenth repeats, so a period alone would as soon pick
 * a dotted eighth as the beat.
 */
const beatFit = (acf: Float64Array, lag: number) =>
  (acfAt(acf, lag) + 0.5 * (acfAt(acf, 2 * lag) + acfAt(acf, lag / 2)) + 0.25 * acfAt(acf, 4 * lag)) / 2.25;

/** The beat period, in frames, that best fits an autocorrelation, near `centre` BPM. */
function bestBeat(acf: Float64Array, fps: number, centre: number, octaves: number) {
  let best = { lag: 0, fit: 0, score: -Infinity };
  for (let lag = (60 * fps) / MAX_BPM; lag <= (60 * fps) / MIN_BPM; lag += 0.25) {
    const fit = beatFit(acf, lag);
    const score = fit * tempoWeight((60 * fps) / lag, centre, octaves);
    if (score > best.score) best = { lag, fit, score };
  }
  return best;
}

/** The same number for tempos within 4% of each other, -1 where there is none (NaN). */
export function tempoClusters(bpms: number[]): number[] {
  const order = bpms
    .map((bpm, i) => ({ bpm, i }))
    .filter(({ bpm }) => !Number.isNaN(bpm))
    .sort((a, b) => a.bpm - b.bpm);
  const clusters = new Array<number>(bpms.length).fill(-1);
  let id = -1;
  let base = 0;
  for (const { bpm, i } of order) {
    if (id < 0 || bpm > base * 1.04) {
      id++;
      base = bpm;
    }
    clusters[i] = id;
  }
  return clusters;
}

/** How a tempo is named and shaded: stronger for a faster one. */
export const describeTempo = (bpm: number, detail: string) => ({
  label: `${Math.round(bpm)} BPM`,
  detail,
  level: 0.3 + 0.7 * Math.max(0, Math.min(1, (bpm - 60) / 120)),
});

function tempoLayer(spectral: Spectral, loud: Loudness, duration: number) {
  const { grid } = spectral;
  const n = spectral.count;
  const fps = 1 / grid.hop;
  const none = { regions: [] as AnalysisRegion[], beats: [] as number[] };
  if (n * grid.hop < 4) return none;

  // Rises above the local average only, so loud stretches don't outweigh quiet ones.
  const average = smooth(spectral.flux, framesFor(0.5, grid));
  const envelope = spectral.flux.map((value, i) => {
    const rise = value - average[i];
    return loud.silent[i] || rise < MIN_RISE * spectral.fullness[i] ? 0 : rise;
  });

  const maxLag = 4 * Math.ceil((60 * fps) / MIN_BPM) + 1;
  const windowFrames = Math.min(n, framesFor(TEMPO_WINDOW_S, grid));
  const step = framesFor(TEMPO_STEP_S, grid);
  const windows = Math.max(1, Math.floor((n - windowFrames) / step) + 1);

  // Each window's autocorrelation, normalised so the windows weigh alike.
  const acfs: (Float64Array | null)[] = [];
  const overall = new Float64Array(maxLag + 1);
  for (let w = 0; w < windows; w++) {
    const from = w * step;
    const to = from + windowFrames;
    let silentFrames = 0;
    for (let i = from; i < to; i++) silentFrames += loud.silent[i];
    const acf = new Float64Array(maxLag + 1);
    for (let lag = 0; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = from; i + lag < to; i++) sum += envelope[i] * envelope[i + lag];
      acf[lag] = sum / Math.max(1, to - from - lag);
    }
    if (acf[0] <= 0 || silentFrames > windowFrames / 2) {
      acfs.push(null);
      continue;
    }
    const zero = acf[0];
    for (let lag = 0; lag <= maxLag; lag++) {
      acf[lag] /= zero;
      overall[lag] += acf[lag];
    }
    acfs.push(acf);
  }
  if (!acfs.some(Boolean)) return none;

  const globalBpm = (60 * fps) / bestBeat(overall, fps, 120, 1).lag;
  const fits = new Array<number>(windows).fill(NaN);
  const bpms = acfs.map((acf, w) => {
    if (!acf) return NaN;
    const local = bestBeat(acf, fps, globalBpm, 0.35);
    fits[w] = local.fit;
    return local.fit < MIN_BEAT_FIT ? NaN : (60 * fps) / local.lag;
  });

  const cluster = tempoClusters(bpms);

  const windowGrid: Grid = {
    offset: grid.offset + ((windowFrames - 1) / 2) * grid.hop,
    hop: step * grid.hop,
    count: windows,
  };
  const runs = levelRuns(cluster, 3);
  const regions = toRegions(runs, windowGrid, duration, (run) => {
    const tempos = bpms.slice(run.first, run.last + 1).filter((bpm) => !Number.isNaN(bpm));
    if (!tempos.length) return null;
    const bpm = tempos.sort((a, b) => a - b)[Math.floor(tempos.length / 2)];
    const steady = meanOf(fits, run.first, run.last) >= 0.45;
    return describeTempo(bpm, `${steady ? 'a steady beat' : 'a loose beat'}; it may feel half or twice as fast`);
  });

  // Each frame's beat period, from the nearest window that found a tempo.
  const period = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const w = Math.max(0, Math.min(windows - 1, Math.round((i - (windowFrames - 1) / 2) / step)));
    period[i] = (60 * fps) / (Number.isNaN(bpms[w]) ? globalBpm : bpms[w]);
  }
  const beats = trackBeats(envelope, period, loud.silent)
    .map((i) => grid.offset + i * grid.hop)
    .filter((time) => regions.some((r) => time >= r.start && time < r.end));
  return { regions, beats };
}

/**
 * Beats as the chain of onsets that best keeps the beat period: each frame
 * scores its own onset strength plus the best earlier beat, less a penalty
 * for straying from the period (dynamic programming, after Ellis 2007).
 */
function trackBeats(envelope: Float64Array, period: Float64Array, silent: Uint8Array) {
  const n = envelope.length;
  let sumSquares = 0;
  for (const value of envelope) sumSquares += value * value;
  const spread = Math.sqrt(sumSquares / Math.max(1, n));
  if (spread === 0) return [];
  const strength = envelope.map((value) => value / spread);

  const tightness = 100;
  const score = new Float64Array(n);
  const previous = new Int32Array(n).fill(-1);
  for (let t = 0; t < n; t++) {
    const p = period[t];
    let best = -Infinity;
    for (let from = Math.max(0, t - Math.round(2 * p)); from <= t - Math.round(p / 2); from++) {
      const value = score[from] - tightness * Math.log((t - from) / p) ** 2;
      if (value > best) {
        best = value;
        previous[t] = from;
      }
    }
    score[t] = strength[t] + (previous[t] >= 0 ? best : 0);
  }

  // The last beat: the latest local peak of the score that is not weak.
  const peaks: number[] = [];
  for (let t = 1; t < n - 1; t++) if (score[t] >= score[t - 1] && score[t] >= score[t + 1]) peaks.push(t);
  if (!peaks.length) return [];
  const typical = peaks.map((t) => score[t]).sort((a, b) => a - b)[Math.floor(peaks.length / 2)];
  let last = peaks[peaks.length - 1];
  for (let k = peaks.length - 1; k >= 0; k--) {
    if (score[peaks[k]] >= 0.5 * typical) {
      last = peaks[k];
      break;
    }
  }

  const beats: number[] = [];
  for (let t = last; t >= 0; t = previous[t]) beats.unshift(t);

  // No beats in silence, nor weak ones trailing at either end.
  const kept = beats.filter((t) => !silent[t]);
  const rms = Math.sqrt(kept.reduce((sum, t) => sum + strength[t] ** 2, 0) / Math.max(1, kept.length));
  let first = 0;
  let end = kept.length;
  while (first < end && strength[kept[first]] < 0.5 * rms) first++;
  while (end > first && strength[kept[end - 1]] < 0.5 * rms) end--;
  return kept.slice(first, end);
}

/* --------------------------------------------------------------- texture */

/**
 * Each pooled frame's power that is clearly hits, and its power that is
 * clearly either. Held notes are steady along time, hits spread across
 * frequency: a median along each way keeps one and drops the other
 * (Fitzgerald 2010). A bin counts only when one side is twice the other
 * (Driedger 2014): the noise in between would pull every file to a half.
 */
function percussiveShare(spectral: Spectral, onProgress: Progress) {
  const { pooled, pooledFrames: frames, pooledBins: bins } = spectral;
  const reach = 8;
  const scratch = new Float64Array(2 * reach + 1);
  const harmonic = new Float32Array(frames * bins);
  const percussive = new Float32Array(frames * bins);

  for (let b = 0; b < bins; b++) {
    for (let t = 0; t < frames; t++) {
      let count = 0;
      for (let u = Math.max(0, t - reach); u <= Math.min(frames - 1, t + reach); u++) scratch[count++] = pooled[u * bins + b];
      harmonic[t * bins + b] = median(scratch, count);
    }
    if (b % 16 === 15) onProgress((b / bins) * 0.5);
  }
  for (let t = 0; t < frames; t++) {
    for (let b = 0; b < bins; b++) {
      let count = 0;
      for (let c = Math.max(0, b - reach); c <= Math.min(bins - 1, b + reach); c++) scratch[count++] = pooled[t * bins + c];
      percussive[t * bins + b] = median(scratch, count);
    }
    if (t % 256 === 255) onProgress(0.5 + (t / frames) * 0.5);
  }

  const hits = new Float64Array(frames);
  const clear = new Float64Array(frames);
  for (let t = 0; t < frames; t++) {
    for (let b = 0; b < bins; b++) {
      const i = t * bins + b;
      const power = pooled[i] * pooled[i];
      if (percussive[i] > 2 * harmonic[i]) {
        hits[t] += power;
        clear[t] += power;
      } else if (harmonic[i] > 2 * percussive[i]) {
        clear[t] += power;
      }
    }
  }
  return { hits, clear };
}

const TEXTURE_LABELS = ['Tonal', 'Mixed', 'Percussive'];
const TEXTURE_SHADES = [0.35, 0.65, 1];

function textureLayer(
  spectral: Spectral,
  { hits, clear }: ReturnType<typeof percussiveShare>,
  loud: Loudness,
  duration: number
) {
  const grid: Grid = {
    offset: spectral.grid.offset + spectral.grid.hop / 2,
    hop: spectral.grid.hop * 2,
    count: hits.length,
  };
  const silent = (t: number) => loud.silent[2 * t] && (2 * t + 1 >= loud.silent.length || loud.silent[2 * t + 1]);
  // Shares of the power summed over two seconds: a drum part is mostly
  // ringing between its hits, frame by frame.
  const radius = framesFor(1, grid);
  const hitPower = smooth(Array.from(hits, (value, t) => (silent(t) ? NaN : value)), radius);
  const clearPower = smooth(Array.from(clear, (value, t) => (silent(t) ? NaN : value)), radius);
  const smoothed = hitPower.map((value, t) => (clearPower[t] > 0 ? value / clearPower[t] : NaN));
  const levels = Array.from(smoothed, (value, t) =>
    silent(t) || Number.isNaN(value) ? -1 : value < 0.06 ? 0 : value < 0.35 ? 1 : 2
  );
  const runs = levelRuns(levels, framesFor(3, grid));
  return toRegions(runs, grid, duration, (run) => ({
    label: TEXTURE_LABELS[run.level],
    detail: `${Math.round(meanOf(smoothed, run.first, run.last) * 100)}% of the sound is hits`,
    level: TEXTURE_SHADES[run.level],
  }));
}

/* ------------------------------------------------------------ brightness */

const BRIGHTNESS_LABELS = ['Dark', 'Medium', 'Bright'];
const BRIGHTNESS_SHADES = [0.35, 0.65, 1];
/** Away from the file's usual brightness by this many octaves counts as darker or brighter. */
const BRIGHTNESS_STEP = 0.35;

function brightnessLayer(spectral: Spectral, loud: Loudness, duration: number) {
  const octaves = Array.from(spectral.centroid, (hz, i) => (loud.silent[i] || !(hz > 0) ? NaN : Math.log2(hz)));
  const smoothed = smooth(octaves, framesFor(1.5, spectral.grid));
  const usual = quantile(smoothed.filter((_, i) => !loud.silent[i]), 0.5);
  if (Number.isNaN(usual)) return [];
  const levels = Array.from(smoothed, (value, i) =>
    loud.silent[i] || Number.isNaN(value)
      ? -1
      : value < usual - BRIGHTNESS_STEP
        ? 0
        : value > usual + BRIGHTNESS_STEP
          ? 2
          : 1
  );
  const runs = levelRuns(levels, framesFor(3, spectral.grid));
  return toRegions(runs, spectral.grid, duration, (run) => ({
    label: BRIGHTNESS_LABELS[run.level],
    detail: `sound centred near ${formatHz(2 ** meanOf(smoothed, run.first, run.last))}`,
    level: BRIGHTNESS_SHADES[run.level],
  }));
}

/* ------------------------------------------------------------------- key */

// Krumhansl-Kessler key profiles: how much each degree of the scale is heard.
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const MAJOR_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const MINOR_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];

export const keyName = (key: number) =>
  key < 12 ? `${MAJOR_NAMES[key]} major` : `${MINOR_NAMES[key - 12]} minor`;

function correlation(a: ArrayLike<number>, b: ArrayLike<number>, shift: number) {
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < 12; i++) {
    meanA += a[i] / 12;
    meanB += b[i] / 12;
  }
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < 12; i++) {
    const x = a[(i + shift) % 12] - meanA;
    const y = b[i] - meanB;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}

/** The key (0-11 major from C, 12-23 minor) a pitch-class profile fits best, and how well. */
export function bestKey(chroma: ArrayLike<number>) {
  let key = -1;
  let fit = -Infinity;
  for (let tonic = 0; tonic < 12; tonic++) {
    const major = correlation(chroma, MAJOR_PROFILE, tonic);
    const minor = correlation(chroma, MINOR_PROFILE, tonic);
    if (major > fit) [key, fit] = [tonic, major];
    if (minor > fit) [key, fit] = [tonic + 12, minor];
  }
  return { key, fit };
}

/** Above this share of hits, what pitch there is comes from the drums. */
const KEY_MAX_HITS = 0.35;

function keyLayer(
  chroma: Chroma,
  spectral: Spectral,
  { hits, clear }: ReturnType<typeof percussiveShare>,
  duration: number
) {
  if (!chroma.count) return [];
  const windowFrames = Math.min(chroma.count, framesFor(20, chroma.grid));
  const step = framesFor(2, chroma.grid);
  const windows = Math.max(1, Math.floor((chroma.count - windowFrames) / step) + 1);

  const sums: Float64Array[] = [];
  let loudest = 0;
  for (let w = 0; w < windows; w++) {
    const sum = new Float64Array(12);
    for (let f = w * step; f < w * step + windowFrames; f++) {
      for (let c = 0; c < 12; c++) sum[c] += chroma.values[f * 12 + c];
    }
    sums.push(sum);
    loudest = Math.max(loudest, sum.reduce((a, b) => a + b, 0));
  }

  // The share of hits over each window, from the pooled frames it spans.
  const pooledHop = spectral.grid.hop * 2;
  const hitShare = (w: number) => {
    const from = Math.floor((w * step * chroma.grid.hop) / pooledHop);
    const to = Math.min(hits.length, Math.ceil(((w * step + windowFrames) * chroma.grid.hop) / pooledHop));
    let hit = 0;
    let all = 0;
    for (let t = from; t < to; t++) {
      hit += hits[t];
      all += clear[t];
    }
    return all > 0 ? hit / all : 0;
  };

  const fits: number[] = [];
  const keys = sums.map((sum, w) => {
    const energy = sum.reduce((a, b) => a + b, 0);
    const { key, fit } = bestKey(sum);
    fits.push(fit);
    return energy < 0.02 * loudest || fit < 0.4 || hitShare(w) > KEY_MAX_HITS ? -1 : key;
  });

  const grid: Grid = {
    offset: chroma.grid.offset + ((windowFrames - 1) / 2) * chroma.grid.hop,
    hop: step * chroma.grid.hop,
    count: windows,
  };
  const runs = levelRuns(keys, 6);
  return toRegions(runs, grid, duration, (run) => {
    const fit = meanOf(fits, run.first, run.last);
    return {
      label: keyName(run.level),
      detail: fit >= 0.8 ? 'a clear fit' : fit >= 0.6 ? 'a fair fit' : 'a loose fit',
      level: Math.max(0.3, Math.min(1, fit)),
    };
  });
}

/* -------------------------------------------------------------- sections */

/**
 * Where the music changes, and which stretches sound alike. The file is cut
 * into blocks, each described by its pitch classes, timbre and loudness;
 * boundaries fall where the blocks before stop resembling the blocks after
 * (Foote 2000); then the stretches between are grouped by likeness.
 */
function sectionsLayer(spectral: Spectral, chroma: Chroma, loud: Loudness, duration: number) {
  const blockHops = BLOCK_HOPS * Math.max(1, Math.ceil(spectral.count / BLOCK_HOPS / MAX_BLOCKS));
  const blockSeconds = blockHops * spectral.grid.hop;
  const count = Math.ceil(spectral.count / blockHops);
  if (count < 4) return [];
  const dims = 12 + BANDS + 1;
  const raw = new Float64Array(count * dims);
  const frames = new Float64Array(count);
  const silentFrames = new Float64Array(count);

  for (let f = 0; f < spectral.count; f++) {
    const b = Math.floor(f / blockHops);
    frames[b]++;
    silentFrames[b] += loud.silent[f];
    for (let band = 0; band < BANDS; band++) {
      raw[b * dims + 12 + band] += 10 * Math.log10(spectral.bands[f * BANDS + band] + 1e-12);
    }
    raw[b * dims + 12 + BANDS] += loud.db[f];
  }
  const chromaPerBlock = (blockHops * HOP) / CHROMA_HOP;
  for (let f = 0; f < chroma.count; f++) {
    const b = Math.min(count - 1, Math.floor(f / chromaPerBlock));
    for (let c = 0; c < 12; c++) raw[b * dims + c] += chroma.values[f * 12 + c];
  }

  const silent = Array.from(frames, (n, b) => silentFrames[b] > n / 2);
  for (let b = 0; b < count; b++) {
    const row = b * dims;
    let chromaTotal = 0;
    for (let c = 0; c < 12; c++) chromaTotal += raw[row + c];
    for (let c = 0; c < 12; c++) raw[row + c] = chromaTotal > 0 ? raw[row + c] / chromaTotal : 0;
    for (let d = 12; d < dims; d++) raw[row + d] /= Math.max(1, frames[b]);
  }

  // Smoothed over neighbouring blocks, then each feature set on one scale.
  const features = new Float64Array(count * dims);
  for (let d = 0; d < dims; d++) {
    const column = smooth(
      Array.from({ length: count }, (_, b) => (silent[b] ? NaN : raw[b * dims + d])),
      1
    );
    const sounding = Array.from(column).filter((_, b) => !silent[b] && !Number.isNaN(column[b]));
    const mean = sounding.reduce((a, b) => a + b, 0) / Math.max(1, sounding.length);
    const spread = Math.sqrt(sounding.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, sounding.length));
    const weight = d < 12 ? 1 / Math.sqrt(12) : d < 12 + BANDS ? 1 / Math.sqrt(BANDS) : 0.5;
    for (let b = 0; b < count; b++) {
      features[b * dims + d] = silent[b] || spread < 1e-9 ? 0 : ((column[b] - mean) / spread) * weight;
    }
  }

  // How alike each pair of blocks is: 1 the same, -1 opposite, 0 with silence.
  const norms = Array.from({ length: count }, (_, b) => {
    let sum = 0;
    for (let d = 0; d < dims; d++) sum += features[b * dims + d] ** 2;
    return Math.sqrt(sum);
  });
  const alike = new Float64Array(count * count);
  for (let i = 0; i < count; i++) {
    for (let j = i; j < count; j++) {
      let dot = 0;
      for (let d = 0; d < dims; d++) dot += features[i * dims + d] * features[j * dims + d];
      const value = norms[i] > 0 && norms[j] > 0 ? dot / (norms[i] * norms[j]) : 0;
      alike[i * count + j] = value;
      alike[j * count + i] = value;
    }
  }

  // Novelty: alike within each side of a boundary, unlike across it.
  const half = Math.max(2, Math.round(6 / blockSeconds));
  const novelty = new Float64Array(count + 1);
  for (let i = 1; i < count; i++) {
    let sum = 0;
    let weights = 0;
    for (let a = -half; a < half; a++) {
      for (let b = -half; b < half; b++) {
        const x = i + a;
        const y = i + b;
        if (x < 0 || y < 0 || x >= count || y >= count) continue;
        const w = Math.exp(-((a + 0.5) ** 2 + (b + 0.5) ** 2) / (2 * (half / 2) ** 2));
        sum += (a < 0 === b < 0 ? 1 : -1) * w * alike[x * count + y];
        weights += w;
      }
    }
    novelty[i] = weights > 0 ? sum / weights : 0;
  }

  // Boundaries: silences begin and end, and the strongest novelty peaks.
  const boundaries = new Set<number>([0, count]);
  for (let b = 1; b < count; b++) if (silent[b] !== silent[b - 1]) boundaries.add(b);
  const threshold = quantile(novelty.subarray(1, count), 0.5);
  const minimum = Math.max(2, Math.round(SECTION_MIN_S / blockSeconds));
  const peaks: number[] = [];
  for (let i = 1; i < count; i++) {
    let isPeak = novelty[i] > threshold;
    const reach = Math.max(1, Math.round(3 / blockSeconds));
    for (let j = Math.max(1, i - reach); j <= Math.min(count - 1, i + reach) && isPeak; j++) {
      if (novelty[j] > novelty[i]) isPeak = false;
    }
    if (isPeak) peaks.push(i);
  }
  peaks.sort((a, b) => novelty[b] - novelty[a]);
  for (const peak of peaks) {
    if ([...boundaries].every((b) => Math.abs(b - peak) >= minimum)) boundaries.add(peak);
  }
  const edges = [...boundaries].sort((a, b) => a - b);

  const segments = edges.slice(0, -1).map((first, k) => ({ first, last: edges[k + 1] - 1 }));
  const sounding = segments.filter((s) => {
    let silentBlocks = 0;
    for (let b = s.first; b <= s.last; b++) silentBlocks += silent[b] ? 1 : 0;
    return silentBlocks <= (s.last - s.first + 1) / 2;
  });

  // Segments alike on average, block against block, share a letter.
  const between = (p: (typeof sounding)[number], q: (typeof sounding)[number]) => {
    let sum = 0;
    for (let i = p.first; i <= p.last; i++) for (let j = q.first; j <= q.last; j++) sum += alike[i * count + j];
    return sum / ((p.last - p.first + 1) * (q.last - q.first + 1));
  };
  const selfAlike = sounding.map((s) => Math.max(1e-6, between(s, s)));
  const groups: number[][] = [];
  const groupOf = sounding.map((segment, s) => {
    let best = -1;
    let bestAlike = -Infinity;
    groups.forEach((members, g) => {
      const likeness =
        members.reduce((sum, m) => sum + between(segment, sounding[m]) / Math.sqrt(selfAlike[s] * selfAlike[m]), 0) /
        members.length;
      if (likeness > bestAlike) [best, bestAlike] = [g, likeness];
    });
    if (best >= 0 && bestAlike >= SECTION_ALIKE) {
      groups[best].push(s);
      return best;
    }
    groups.push([s]);
    return groups.length - 1;
  });

  // Touching segments with one letter are one section.
  const merged: { first: number; last: number; group: number }[] = [];
  sounding.forEach((segment, s) => {
    const tail = merged[merged.length - 1];
    if (tail && tail.group === groupOf[s] && tail.last + 1 === segment.first) tail.last = segment.last;
    else merged.push({ ...segment, group: groupOf[s] });
  });

  // Letters in order of first hearing, once merging has settled.
  const letters = new Map<number, number>();
  for (const section of merged) if (!letters.has(section.group)) letters.set(section.group, letters.size);
  const heard = new Map<number, number>();
  for (const section of merged) heard.set(section.group, (heard.get(section.group) ?? 0) + 1);

  const blockGrid: Grid = {
    offset: spectral.grid.offset + ((blockHops - 1) / 2) * spectral.grid.hop,
    hop: blockSeconds,
    count,
  };
  return merged.map((section) => {
    const letter = letters.get(section.group) ?? 0;
    const times = heard.get(section.group) ?? 1;
    return {
      start: edgeAt(blockGrid, section.first, duration),
      end: edgeAt(blockGrid, section.last + 1, duration),
      label: sectionLetter(letter),
      detail: times === 1 ? 'heard once' : `heard ${times} times`,
      level: 0.85,
      group: letter,
    };
  });
}

/** Sections are never shorter than this, in seconds. */
const SECTION_MIN_S = 6;
/** Segments at least this alike, on a scale where each is 1 with itself, share a letter. */
const SECTION_ALIKE = 0.4;

const sectionLetter = (group: number) =>
  group < 26 ? String.fromCharCode(65 + group) : `${String.fromCharCode(65 + (group % 26))}${Math.floor(group / 26)}`;
