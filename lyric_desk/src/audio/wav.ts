/** Mono 16-bit WAV: how takes are stored, and saved for a DAW. */
export function encodeWav(samples: Float32Array, rate: number): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 0x7fff), true)
  }
  return new Blob([view.buffer as ArrayBuffer], { type: 'audio/wav' })
}

/** Just under full scale: -1 dB. */
const NORMAL_PEAK = 0.89
/** Without a limit, a take where nobody sings would be a roar of noise. */
const MOST_GAIN = 100

/** A voice made as loud as it can be, as a DAW normalizes a take. */
export function normalized(samples: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  const peak = samples.reduce((most, v) => Math.max(most, Math.abs(v)), 0)
  if (!peak) return samples
  const gain = Math.min(MOST_GAIN, NORMAL_PEAK / peak)
  return samples.map((v) => v * gain)
}

/** Reads back what encodeWav wrote, sample for sample: no browser decoder, which would resample. */
export function decodeWav(bytes: ArrayBuffer): { samples: Float32Array<ArrayBuffer>; rate: number } {
  const view = new DataView(bytes)
  if (bytes.byteLength < 44 || view.getUint32(36) !== 0x64617461 || view.getUint16(22, true) !== 1) {
    throw new Error('not a take')
  }
  const samples = new Float32Array(Math.min(view.getUint32(40, true), bytes.byteLength - 44) >> 1)
  for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(44 + i * 2, true) / 0x7fff
  return { samples, rate: view.getUint32(24, true) }
}

/** A stretch of song and the sound over it; `offset` is where its first sample belongs. */
export interface Piece {
  start: number
  end: number
  samples: Float32Array
  offset: number
}

/**
 * Pieces of takes, never two at once, on a silent track starting at the song's
 * zero, so that it falls into place beside the instrumental.
 */
export function placeInSong(pieces: Piece[], rate: number): Float32Array<ArrayBuffer> {
  const at = (time: number) => Math.max(0, Math.round(time * rate))
  const track = new Float32Array(pieces.reduce((most, piece) => Math.max(most, at(piece.end)), 0))
  const fade = Math.round(0.006 * rate)
  for (const { start, end, samples, offset } of pieces) {
    // Where the same sound goes on in the next piece, one fades out as the other fades in.
    const goesOn = pieces.some((next) => next.start === end && next.samples === samples && next.offset === offset)
    const [from, last, shift] = [at(start), goesOn ? at(end) + fade : at(end) - 1, Math.round(offset * rate)]
    for (let i = from; i <= last; i++) {
      const edge = Math.min(1, (i - from) / fade, (last - i) / fade)
      track[i] += (samples[i - shift] ?? 0) * edge
    }
  }
  return track
}

/** Below this a file is silent: about -80 dB. */
const SILENT = 1e-4
/** Left around what is heard, for the start and the end of a breath. */
const AROUND_S = 0.05

/** From the first to the last sound of a track that may start with minutes of silence, in seconds. */
export function heardIn(samples: Float32Array, rate: number): { start: number; end: number } | null {
  const first = samples.findIndex((v) => Math.abs(v) > SILENT)
  if (first < 0) return null
  let last = samples.length - 1
  while (Math.abs(samples[last]) <= SILENT) last--
  return { start: Math.max(0, first / rate - AROUND_S), end: Math.min(samples.length / rate, (last + 1) / rate + AROUND_S) }
}
