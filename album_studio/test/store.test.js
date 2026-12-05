import { describe, expect, it } from 'vitest';

import {
  EMPTY_RECORD,
  albumRecord,
  loadState,
  markDownloaded,
  markSeen,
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

  it('updates one album and leaves the others', () => {
    const state = updateAlbum(loadState(memoryStorage()), 'a', (r) => markSeen(r, 'neon', 1));

    expect(albumRecord(state, 'a').seen).toHaveLength(1);
    expect(albumRecord(state, 'b')).toEqual(EMPTY_RECORD);
  });
});
