// massembler's own file, not a copy: it has no imports, and one place to tune.
import { analyseMono } from '../../../massembler/src/utils/audioAnalysis.ts'
import type { Heard } from '../model/song.ts'

export interface AnalysisRequest {
  samples: Float32Array<ArrayBuffer>
  rate: number
}
export type AnalysisReply = { progress: number } | { heard: Heard }

const reply = (message: AnalysisReply) => (self as unknown as Worker).postMessage(message)

self.onmessage = (event: MessageEvent<AnalysisRequest>) => {
  const { samples, rate } = event.data
  const { beats, layers } = analyseMono(samples, rate, (progress) => reply({ progress }))
  reply({ heard: { beats, sections: layers.sections.map(({ start, label }) => ({ start, label })) } })
}
