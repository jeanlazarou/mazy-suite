import { describe, expect, it } from 'vitest';
import { CUSTOM_PLAYLIST } from '../src/utils/albums';
import {
  PlayingSet, SetItem, albumItems, restoreSet, savedSong, startSet, step, upcomingTrack, withItems
} from '../src/utils/playingSet';

const track = (title: string) => ({ url: `/music/${title}.mp3`, title, authors: ['Me'], volume: 80 });
// "One#2" is a second copy of One in the list
const items = (...names: string[]): SetItem[] => names.map(name => ({ id: name, track: track(name.split('#')[0]) }));
const start = (list: SetItem[], index: number) => startSet(CUSTOM_PLAYLIST, list, index)!;
const next = (set: PlayingSet) => step(set, 1)!;
const previous = (set: PlayingSet) => step(set, -1)!;

describe('going through a set', () => {
  it('goes to the next and previous song, round at both ends', () => {
    const list = items('One', 'Two', 'Three');
    expect(next(start(list, 0)).track.title).toBe('Two');
    expect(next(start(list, 2)).track.title).toBe('One');
    expect(previous(start(list, 1)).track.title).toBe('One');
    expect(previous(start(list, 0)).track.title).toBe('Three');
  });

  it('announces the next song, none after the last', () => {
    const list = items('One', 'Two');
    expect(upcomingTrack(start(list, 0))?.title).toBe('Two');
    expect(upcomingTrack(start(list, 1))).toBeNull();
  });

  it('does not start on a song that is not there', () => {
    expect(startSet('album', [], 0)).toBeNull();
    expect(startSet('album', items('One'), -1)).toBeNull();
  });

  it('gets past a song that is in the list twice', () => {
    let set = start(items('One', 'Two', 'One#2', 'Four'), 0);
    const played = [set.track.title];
    for (let i = 0; i < 3; i++) {
      set = withItems(next(set), set.items);
      played.push(set.track.title);
    }
    expect(played).toEqual(['One', 'Two', 'One', 'Four']);
  });
});

describe('changing the list while playing it', () => {
  it('follows the song when it moves', () => {
    const set = withItems(start(items('One', 'Two', 'Three'), 0), items('Two', 'One', 'Three'));
    expect(set.index).toBe(1);
    expect(next(set).track.title).toBe('Three');
  });

  it('keeps the song playing once removed, then goes on where it was', () => {
    const set = withItems(start(items('One', 'Two', 'Four', 'Five'), 1), items('One', 'Four', 'Five'));
    expect(set.track.title).toBe('Two');
    expect(upcomingTrack(set)?.title).toBe('Four');
    expect(next(set).track.title).toBe('Four');
    expect(previous(set).track.title).toBe('One');
  });

  it('copes with more changes after the song was removed', () => {
    const removed = withItems(start(items('One', 'Two', 'Four', 'Five'), 1), items('One', 'Four', 'Five'));
    expect(next(withItems(removed, items('One', 'Five'))).track.title).toBe('Five');
    expect(next(withItems(removed, items('Zero', 'One', 'Four', 'Five'))).track.title).toBe('Four');
  });

  it('goes on with a song added after the last one was removed', () => {
    const removed = withItems(start(items('One', 'Two'), 1), items('One'));
    expect(upcomingTrack(removed)).toBeNull();
    expect(next(removed).track.title).toBe('One');
    expect(next(withItems(removed, items('One', 'New'))).track.title).toBe('New');
  });

  it('has nowhere to go in an emptied list', () => {
    const emptied = withItems(start(items('One'), 0), []);
    expect(step(emptied, 1)).toBeNull();
    expect(step(emptied, -1)).toBeNull();
    expect(next(withItems(emptied, items('New'))).track.title).toBe('New');
  });
});

describe('finding the song again after a reload', () => {
  const album = (...names: string[]) => albumItems(names.map(track));

  it('finds it in its album, also if the album was reordered', () => {
    const saved = savedSong(startSet('album', album('One', 'Two'), 1)!);
    expect(restoreSet(saved, album('One', 'Two'))?.index).toBe(1);
    expect(restoreSet(saved, album('Two', 'One'))?.index).toBe(0);
    expect(restoreSet(saved, album('One'))).toBeNull();
  });

  it('finds the right copy in the custom playlist, or none', () => {
    const saved = savedSong(start(items('One', 'Two', 'One#2'), 2));
    expect(restoreSet(saved, items('One', 'Two', 'One#2'))?.index).toBe(2);
    expect(restoreSet(saved, items('One', 'Two'))).toBeNull();
  });
});
