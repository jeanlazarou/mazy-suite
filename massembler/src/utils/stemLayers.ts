/**
 * Layers from what the optional server hears (massembler_server): where the
 * vocals, drums, bass and other instruments play, and the tempo from its
 * beats. The server only measures; what counts as playing is decided here.
 */
import { AnalysisRegion, describeTempo, levelRuns, quantile, tempoClusters } from './audioAnalysis';

export type StemId = 'vocals' | 'drums' | 'bass' | 'other';

/** The server's answer. */
export interface ServerAnalysis {
  duration: number;
  /** Seconds between two values of a stem's curve. */
  hop: number;
  /** Each stem's level over time, in dBFS. */
  stems: Record<StemId, number[]>;
  beats: number[];
  /** The first beat of each bar. */
  downbeats: number[];
}

/** A stem plays while it is within this of its own loud parts... */
const PLAYING_BELOW_DB = 20;
/** ...and is not in the song at all when it stays this far under the loudest stem. */
const ABSENT_BELOW_DB = 32;
/** Shorter sounds than this are left-overs of the separation. */
const SHORTEST_S = 0.4;
/** Silences up to this long belong to the part around them: a breath, a rest between hits. */
const REST_S: Record<StemId, number> = { vocals: 1, drums: 2, bass: 1.5, other: 1.5 };

const LABELS: Record<StemId, string> = {
  vocals: 'Vocals',
  drums: 'Drums',
  bass: 'Bass',
  other: 'Other',
};

const loudLevel = (curve: number[]) => quantile(curve, 0.95);

export function stemRegions(id: StemId, analysis: ServerAnalysis): AnalysisRegion[] {
  const { stems, hop, duration } = analysis;
  const curve = stems[id];
  const loud = loudLevel(curve);
  const loudest = Math.max(...Object.values(stems).filter((c) => c.length).map(loudLevel));
  if (!(loud > loudest - ABSENT_BELOW_DB)) return [];

  const playing = curve.map((db) => (db > loud - PLAYING_BELOW_DB ? 1 : 0));
  // Rests are closed first, so the hits either side of one hold together.
  const closed = new Array<number>(curve.length).fill(0);
  let last = -Infinity;
  playing.forEach((on, i) => {
    if (!on) return;
    const from = (i - last - 1) * hop <= REST_S[id] ? last + 1 : i;
    for (let j = from; j <= i; j++) closed[j] = 1;
    last = i;
  });
  const shortest = Math.round(SHORTEST_S / hop);

  return levelRuns(closed, 1)
    .filter((run) => run.level === 1 && run.last - run.first + 1 >= shortest)
    .map((run) => {
      const sounding = curve.slice(run.first, run.last + 1).filter((db) => db > loud - PLAYING_BELOW_DB);
      const below = Math.max(0, Math.round(loud - quantile(sounding, 0.75)));
      return {
        start: run.first * hop,
        end: Math.min(duration, (run.last + 1) * hop),
        label: LABELS[id],
        detail: below <= 2 ? 'at their loudest' : `${below} dB below their loudest`,
        level: Math.max(0.2, 1 - below / 20),
      };
    });
}

/** Beats either side over which a tempo is measured: the server's beats sit on 20 ms frames. */
const TEMPO_REACH = 4;
/** A tempo held for fewer beats than this is a slip or a fill. */
const SHORTEST_TEMPO_BEATS = 16;

export function tempoFromBeats(beats: number[]): AnalysisRegion[] {
  if (beats.length < SHORTEST_TEMPO_BEATS) return [];
  const bpms = beats.map((_, i) => {
    const from = Math.max(0, i - TEMPO_REACH);
    const to = Math.min(beats.length - 1, i + TEMPO_REACH);
    return (60 * (to - from)) / (beats[to] - beats[from]);
  });
  return levelRuns(tempoClusters(bpms), SHORTEST_TEMPO_BEATS).map((run) => {
    const bpm = quantile(bpms.slice(run.first, run.last + 1), 0.5);
    return {
      start: beats[run.first],
      end: beats[Math.min(run.last + 1, beats.length - 1)],
      ...describeTempo(bpm, 'from the server'),
    };
  });
}
