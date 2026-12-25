/** Waveform drawing, from peaks worked out once per song. */
const BIN = 256

const cache = new WeakMap<AudioBuffer, Float32Array>()

/** The loudest sample of each bin, over all channels. */
function peaksOf(buffer: AudioBuffer): Float32Array {
  const cached = cache.get(buffer)
  if (cached) return cached
  const peaks = new Float32Array(Math.ceil(buffer.length / BIN))
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < data.length; i++) {
      const level = Math.abs(data[i])
      const bin = (i / BIN) | 0
      if (level > peaks[bin]) peaks[bin] = level
    }
  }
  cache.set(buffer, peaks)
  return peaks
}

export function drawWaveform(ctx: CanvasRenderingContext2D, buffer: AudioBuffer, start: number, end: number, colour: string) {
  const { width, height } = ctx.canvas
  const peaks = peaksOf(buffer)
  const binAt = (x: number) => ((start + (x / width) * (end - start)) * buffer.sampleRate) / BIN
  ctx.fillStyle = colour
  for (let x = 0; x < width; x++) {
    const first = Math.max(0, Math.floor(binAt(x)))
    const last = Math.min(peaks.length, Math.max(first + 1, Math.floor(binAt(x + 1))))
    let peak = 0
    for (let bin = first; bin < last; bin++) if (peaks[bin] > peak) peak = peaks[bin]
    const tall = Math.max(1, Math.min(1, peak) * height)
    ctx.fillRect(x, (height - tall) / 2, 1, tall)
  }
}
