import { useEffect, useState } from 'react';
import {
  ServerProgress,
  askServer,
  checkServer,
  describeProgress,
  loadServerUrl,
  saveServerUrl,
} from './analysisServer';
import { audioBufferToWav } from './projectManager';
import type { ServerAnalysis } from './stemLayers';

export interface ServerConnection {
  /** Empty until the user gives one: the server's layers do not exist without it. */
  url: string;
  /** Null while checking, and once connected. */
  problem: string | null;
  connected: boolean;
  /** Use this address, check it again if it is the same one, or none when empty. */
  connect: (url: string) => void;
}

export function useServerConnection(): ServerConnection {
  // A new object on every connect, so the same address is checked again.
  const [target, setTarget] = useState(() => ({ url: loadServerUrl() }));
  const [checked, setChecked] = useState<{ target: object; problem: string | null } | null>(null);

  useEffect(() => {
    if (!target.url) return;
    let current = true;
    void checkServer(target.url, window.location.origin).then((problem) => {
      if (current) setChecked({ target, problem });
    });
    return () => {
      current = false;
    };
  }, [target]);

  const answer = checked?.target === target ? checked : null;
  return {
    url: target.url,
    problem: answer?.problem ?? null,
    connected: answer !== null && answer.problem === null,
    connect: (url) => {
      saveServerUrl(url);
      setTarget({ url });
    },
  };
}

interface Job {
  analysis?: ServerAnalysis;
  /** What to say while it runs, or why it failed. */
  message: string;
  failed: boolean;
  listeners: Set<() => void>;
}

/** Kept with the buffer, as the browser's own analysis is; a failed one is tried again. */
const jobs = new WeakMap<AudioBuffer, Job>();

function startJob(url: string, buffer: AudioBuffer): Job {
  const job: Job = { message: 'Sending the audio…', failed: false, listeners: new Set() };
  const update = (change: Partial<Job>) => {
    Object.assign(job, change);
    job.listeners.forEach((listener) => listener());
  };
  const onProgress = (progress: ServerProgress) => update({ message: describeProgress(progress) });

  // The decoded audio rather than the original file: decoders disagree on
  // where an MP3 starts, and the regions must fall where this app plays them.
  askServer(url, audioBufferToWav(buffer), onProgress).then(
    (analysis) => update({ analysis, message: '' }),
    (error: unknown) => {
      console.error('Server analysis failed:', error);
      jobs.delete(buffer);
      update({ failed: true, message: 'The server could not analyse this file' });
    }
  );
  return job;
}

export interface ServerAnalysisState {
  analysis: ServerAnalysis | null;
  message: string;
  failed: boolean;
}

const NOTHING_YET: ServerAnalysisState = { analysis: null, message: '', failed: false };

/** What the server hears in a file; the file is only sent once this is `wanted`. */
export function useServerAnalysis(
  buffer: AudioBuffer,
  { url, connected }: ServerConnection,
  wanted: boolean
): ServerAnalysisState {
  const [state, setState] = useState(NOTHING_YET);

  useEffect(() => {
    let job = jobs.get(buffer);
    if (!job) {
      if (!wanted || !connected) return;
      job = startJob(url, buffer);
      jobs.set(buffer, job);
    }
    const current = job;
    const read = () =>
      setState({ analysis: current.analysis ?? null, message: current.message, failed: current.failed });
    read();
    current.listeners.add(read);
    return () => {
      current.listeners.delete(read);
    };
  }, [buffer, url, connected, wanted]);

  return state;
}
