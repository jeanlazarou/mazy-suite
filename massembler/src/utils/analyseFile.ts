/**
 * Runs the audio analysis in a worker, once per file: the result is kept with
 * its buffer, so reopening the editor finds it ready.
 */
import { useEffect, useState } from 'react';
import type { AnalysisReply, AnalysisRequest } from './analysis.worker';
import { AudioAnalysis, mixDown } from './audioAnalysis';

interface Job {
  progress: number;
  analysis?: AudioAnalysis;
  failed?: boolean;
  listeners: Set<() => void>;
}

const jobs = new WeakMap<AudioBuffer, Job>();

function startJob(buffer: AudioBuffer): Job {
  const job: Job = { progress: 0, listeners: new Set() };
  const update = (change: Partial<Job>) => {
    Object.assign(job, change);
    job.listeners.forEach((listener) => listener());
  };

  const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<AnalysisReply>) => {
    if ('progress' in e.data) {
      update({ progress: e.data.progress });
      return;
    }
    update({ progress: 1, analysis: e.data.analysis });
    worker.terminate();
  };
  worker.onerror = (e) => {
    console.error('Audio analysis failed:', e.message);
    jobs.delete(buffer); // the next opening tries again
    update({ failed: true });
    worker.terminate();
  };

  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const request: AnalysisRequest = mixDown(channels, buffer.sampleRate);
  worker.postMessage(request, [request.samples.buffer]);
  return job;
}

export interface AnalysisState {
  analysis: AudioAnalysis | null;
  /** 0 to 1 while it runs. */
  progress: number;
  failed: boolean;
}

/** A file's analysis, started the first time it is `wanted`. */
export function useAudioAnalysis(buffer: AudioBuffer, wanted: boolean): AnalysisState {
  const [state, setState] = useState<AnalysisState>({ analysis: null, progress: 0, failed: false });

  useEffect(() => {
    if (!wanted) return;
    let job = jobs.get(buffer);
    if (!job) {
      job = startJob(buffer);
      jobs.set(buffer, job);
    }
    const current = job;
    const read = () =>
      setState({
        analysis: current.analysis ?? null,
        progress: current.progress,
        failed: current.failed ?? false,
      });
    read();
    current.listeners.add(read);
    return () => {
      current.listeners.delete(read);
    };
  }, [buffer, wanted]);

  return state;
}
