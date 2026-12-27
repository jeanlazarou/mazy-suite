import { Lyric } from "../types";

export const parseSRT = (srtContent: string): Lyric[] => {
  const cues = srtContent.replace(/\r\n?/g, "\n").trim().split(/\n\s*\n/);
  return cues.flatMap((cue) => {
    const [, times, ...words] = cue.trim().split("\n");
    const text = words.join(" ").trim();
    if (!times?.includes(" --> ") || !text) return [];
    const [start, end] = times.split(" --> ").map(timeToSeconds);
    return [{ start, end, text }];
  });
};

const timeToSeconds = (time: string): number => {
  const [hours, minutes, seconds] = time.split(":");
  // SRT writes the milliseconds after a comma: "00:01:23,459"
  return (
    parseFloat(hours) * 3600 + parseFloat(minutes) * 60 + parseFloat(seconds.replace(",", "."))
  );
};
