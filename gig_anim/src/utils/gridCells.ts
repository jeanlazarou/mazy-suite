import { Lyric } from '../types';

/**
 * The text of each cell of a grid of `columns` by at least `minRows`: the
 * song's lines, in reading order, again and again to fill it. A song too long
 * for that gets each different line once, on more rows if need be, so that
 * every line has a cell to light up.
 */
export const gridCells = (song: Lyric[], columns: number, minRows: number): { cells: string[]; rows: number } => {
  const lines = song.map(line => line.text);
  const shown = lines.length > columns * minRows ? [...new Set(lines)] : lines;
  if (shown.length === 0) return { cells: [], rows: minRows };

  const rows = Math.max(minRows, Math.ceil(shown.length / columns));
  return { cells: Array.from({ length: columns * rows }, (_, i) => shown[i % shown.length]), rows };
};
