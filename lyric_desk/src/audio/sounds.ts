/** The sound of the open song's takes: always as stored, decoded only once needed. */
import { audioContext } from './player.ts'
import { decodeWav, normalized } from './wav.ts'

let blobs = new Map<string, Blob>()
const buffers = new Map<string, Promise<AudioBuffer | null>>()

export function holdSounds(sounds: Map<string, Blob>) {
  blobs = new Map(sounds)
  buffers.clear()
}

export const holdSound = (takeId: string, blob: Blob) => blobs.set(takeId, blob)
export const heldSounds = (): ReadonlyMap<string, Blob> => blobs

/** Null when the sound is missing or damaged. */
export function soundBuffer(takeId: string): Promise<AudioBuffer | null> {
  let buffer = buffers.get(takeId)
  if (!buffer) {
    buffer = decode(blobs.get(takeId))
    buffers.set(takeId, buffer)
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
