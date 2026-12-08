import { describe, expect, it } from 'vitest';

import {
  EMPTY_RECORD,
  albumRecord,
  forgetDownloads,
  loadState,
  markDownloaded,
  markSeen,
  pendingDownload,
  saveState,
  setNote,
  setSlot,
  updateAlbum,
} from '../src/store.js';

function memoryStorage(initial = {}) {
  const values = { ...initial };

  return {
    getItem: (key) => values[key] ?? null,
    setItem: (key, value) => {
      values[key] = value;
    },
  };
}

describe('store', () => {
  it('starts from the defaults, and survives a broken entry', () => {
    expect(loadState(memoryStorage()).layout).toBe('split');
    expect(loadState(memoryStorage({ 'album-studio': '{broken' })).albums).toEqual({});
  });

  it('saves and restores', () => {
    const storage = memoryStorage();

    saveState({ ...loadState(storage), album: 'colors' }, storage);

    expect(loadState(storage).album).toBe('colors');
  });

  it('keeps one entry per theme in the trail, the latest last', () => {
    let record = EMPTY_RECORD;

    record = markSeen(record, 'plum', 1);
    record = markSeen(record, 'prism', 2);
    record = markSeen(record, 'plum', 3);

    expect(record.seen).toEqual([
      { theme: 'prism', at: 2 },
      { theme: 'plum', at: 3 },
    ]);
  });

  it('adds a theme to the trail when it is put in a slot, not when a switch changes', () => {
    let record = setSlot(EMPTY_RECORD, 'a', { theme: 'garnet', dark: true }, 1);

    record = setSlot(record, 'a', { theme: 'garnet', dark: false }, 2);

    expect(record.a.dark).toBe(false);
    expect(record.seen).toEqual([{ theme: 'garnet', at: 1 }]);
  });

  it('keeps notes and downloads per theme', () => {
    let record = setNote(EMPTY_RECORD, 'dusk', 'too cold for this cover');

    record = markDownloaded(record, 'dusk', 5);
    expect(record.notes).toEqual({ dusk: 'too cold for this cover' });
    expect(record.downloaded).toEqual({ dusk: 5 });

    expect(setNote(record, 'dusk', '  ').notes).toEqual({});
  });

  describe('a download not in the data folder yet', () => {
    const liner = { theme: 'liner', known: true };
    const garnet = { theme: 'garnet', known: true };

    let record = markDownloaded(EMPTY_RECORD, 'garnet', 5);

    record = markDownloaded(record, 'plum', 9);

    it('is the last download, while the file has another theme', () => {
      expect(pendingDownload(record, liner)).toEqual({ theme: 'plum', at: 9 });
      expect(pendingDownload(markDownloaded(record, 'garnet', 12), liner)).toEqual({ theme: 'garnet', at: 12 });
    });

    it('is gone once the file has its theme, and when there is no file or no download', () => {
      expect(pendingDownload(record, { theme: 'plum', known: true })).toBeNull();
      expect(pendingDownload(markDownloaded(record, 'garnet', 12), garnet)).toBeNull();
      expect(pendingDownload(record, null)).toBeNull();
      expect(pendingDownload(EMPTY_RECORD, liner)).toBeNull();
    });

    it('stays while the file names an unknown theme, drawn with the default', () => {
      const unknown = { theme: 'default', known: false };

      expect(pendingDownload(markDownloaded(EMPTY_RECORD, 'default', 3), unknown)).toEqual({ theme: 'default', at: 3 });
    });

    it('is forgotten with the ones before it, and a later download counts again', () => {
      const forgotten = forgetDownloads(record, 10);

      expect(pendingDownload(forgotten, liner)).toBeNull();
      expect(forgotten.downloaded).toEqual(record.downloaded);
      expect(pendingDownload(markDownloaded(forgotten, 'garnet', 11), liner)).toEqual({ theme: 'garnet', at: 11 });
    });

    it('works on a record saved before downloads could be forgotten', () => {
      const { forgotten, ...old } = record;

      expect(pendingDownload({ ...EMPTY_RECORD, ...old }, liner)).toEqual({ theme: 'plum', at: 9 });
    });
  });

  it('updates one album and leaves the others', () => {
    const state = updateAlbum(loadState(memoryStorage()), 'a', (r) => markSeen(r, 'neon', 1));

    expect(albumRecord(state, 'a').seen).toHaveLength(1);
    expect(albumRecord(state, 'b')).toEqual(EMPTY_RECORD);
  });
});
