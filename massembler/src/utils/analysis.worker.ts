import { analyseMono, AudioAnalysis } from './audioAnalysis';

/** What analyseFile sends: a mono signal, as mixDown gives it. */
export interface AnalysisRequest {
  samples: Float32Array;
  rate: number;
}

export type AnalysisReply = { progress: number } | { analysis: AudioAnalysis };

const reply = (message: AnalysisReply) => (self as unknown as Worker).postMessage(message);

self.onmessage = (e: MessageEvent<AnalysisRequest>) => {
  const { samples, rate } = e.data;
  reply({ analysis: analyseMono(samples, rate, (progress) => reply({ progress })) });
};
