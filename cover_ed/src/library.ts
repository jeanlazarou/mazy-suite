import { Changes, Mp3File } from './types';

export type SortKey = 'title' | 'artist' | 'album';

/** What the edit form holds: the year is a number, or '' when empty */
export interface FormValues {
  title: string;
  artist: string;
  album: string;
  year: number | string;
}

/** A song without a title goes by its file name, which isn't saved as one */
export const displayTitle = (file: Mp3File) => file.title || file.name;

export function searchAndSort(files: Mp3File[], search: string, sortBy: SortKey): Mp3File[] {
  const text = (file: Mp3File, key: SortKey) => (key === 'title' ? displayTitle(file) : file[key] ?? '');
  const wanted = search.trim().toLowerCase();

  return files
    .filter(file => (['title', 'artist', 'album'] as const).some(key => text(file, key).toLowerCase().includes(wanted)))
    .sort((a, b) => text(a, sortBy).localeCompare(text(b, sortBy)));
}

/** Each folder on the way to this one, from the root or the drive */
export function breadcrumbs(dir: string): { label: string; path: string }[] {
  if (!dir) return [];

  const windows = /^([A-Za-z]:|\\\\[^\\]+\\[^\\]+)/.exec(dir)?.[1]; // a drive or a network share
  const separator = windows ? '\\' : '/';
  const root = windows ? { label: windows, path: windows + separator } : { label: 'Root', path: '/' };
  const names = dir.slice(windows?.length ?? 0).split(windows ? /[\\/]/ : '/').filter(Boolean);

  return [root, ...names.map((label, index) => ({
    label,
    path: root.path + names.slice(0, index + 1).join(separator),
  }))];
}

export const initialValues = (file?: Mp3File): FormValues => ({
  title: file?.title ?? '',
  artist: file?.artist ?? '',
  album: file?.album ?? '',
  year: file?.year ?? '',
});

/** For one song: what was changed in the form, emptied fields included */
export function changesTo(file: Mp3File, values: FormValues): Changes {
  const before = initialValues(file);
  const changes: Changes = {};
  for (const key of ['title', 'artist', 'album', 'year'] as const) {
    if (String(values[key]).trim() !== String(before[key]).trim()) changes[key] = String(values[key]).trim();
  }
  return changes;
}

/** For several songs: what was filled in, an empty field leaves each as it is */
export function bulkChanges(values: FormValues): Changes {
  const changes: Changes = {};
  for (const key of ['artist', 'album', 'year'] as const) {
    const value = String(values[key]).trim();
    if (value) changes[key] = value;
  }
  return changes;
}
