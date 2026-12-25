import { mixDown } from '../../../massembler/src/utils/audioAnalysis.ts'
import type { Heard } from '../model/song.ts'
import type { AnalysisReply, AnalysisRequest } from './analysis.worker.ts'

/** Listens to a song in a worker, so the page stays usable meanwhile. */
export function analyse(buffer: AudioBuffer, onProgress: (fraction: number) => void): Promise<Heard> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<AnalysisReply>) => {
      if ('progress' in data) return onProgress(data.progress)
      worker.terminate()
      resolve(data.heard)
    }
    worker.onerror = (event) => {
      worker.terminate()
      reject(new Error(event.message))
    }
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c))
    const request = mixDown(channels, buffer.sampleRate) as AnalysisRequest
    worker.postMessage(request, [request.samples.buffer])
  })
}
