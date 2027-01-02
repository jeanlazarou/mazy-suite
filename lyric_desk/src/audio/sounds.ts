/** The sound of the open song's takes: always as stored, decoded only once needed. */
import { audioContext } from './player.ts'
import { decodeWav, normalized } from './wav.ts'

let blobs = new Map<string, Blob>()
const buffers = new Map<string, Promise<AudioBuffer | null>>()

export function holdSounds(sounds: Map<string, Blob>) {
  blobs = new Map(sounds)
  buffers.clear()
}

export const holdSound = (soundId: string, blob: Blob) => blobs.set(soundId, blob)
export const heldSounds = (): ReadonlyMap<string, Blob> => blobs

/** Null when the sound is missing or damaged. */
export function soundBuffer(soundId: string): Promise<AudioBuffer | null> {
  let buffer = buffers.get(soundId)
  if (!buffer) {
    buffer = decode(blobs.get(soundId))
    buffers.set(soundId, buffer)
  }
  return buffer
}

async function decode(blob: Blob | undefined) {
  if (!blob) return null
  try {
    const { samples, rate } = decodeWav(await blob.arrayBuffer())
    if (!samples.length) return null
    const buffer = audioContext().createBuffer(1, samples.length, rate)
    // Here too, for the takes stored before they were normalized.
    buffer.copyToChannel(normalized(samples), 0)
    return buffer
  } catch (error) {
    console.error('A take could not be read:', error)
    return null
  }
}

/** A sound at another rate, for takes recorded on different interfaces to go in one file. */
export async function samplesAt(buffer: AudioBuffer, rate: number): Promise<Float32Array> {
  if (buffer.sampleRate === rate) return buffer.getChannelData(0)
  const offline = new OfflineAudioContext(1, Math.ceil(buffer.duration * rate), rate)
  const source = offline.createBufferSource()
  source.buffer = buffer
  source.connect(offline.destination)
  source.start()
  return (await offline.startRendering()).getChannelData(0)
}

/** A voice from an audio file, all its channels as one. Its rate becomes the player's. */
export async function readVoice(file: Blob): Promise<{ samples: Float32Array<ArrayBuffer>; rate: number }> {
  const buffer = await audioContext().decodeAudioData(await file.arrayBuffer())
  const samples = new Float32Array(buffer.length)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c)
    for (let i = 0; i < samples.length; i++) samples[i] += channel[i] / buffer.numberOfChannels
  }
  return { samples, rate: buffer.sampleRate }
}
