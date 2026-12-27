import { describe, expect, it } from 'vitest';
import { breadcrumbs, bulkChanges, changesTo, displayTitle, initialValues, searchAndSort } from '../src/library';
import { Mp3File } from '../src/types';

const song = (values: Partial<Mp3File>): Mp3File => ({ path: `/music/${values.name}.mp3`, name: 'file', ...values });

describe('changes to one song', () => {
  const file = song({ title: 'A', artist: 'Me', year: 2020 });

  it('are only what was changed', () => {
    expect(changesTo(file, initialValues(file))).toEqual({});
    expect(changesTo(file, { ...initialValues(file), album: ' New ' })).toEqual({ album: 'New' });
    expect(changesTo(file, { ...initialValues(file), year: 2021 })).toEqual({ year: '2021' });
  });

  it('remove what was emptied', () => {
    expect(changesTo(file, { ...initialValues(file), artist: '', year: '' })).toEqual({ artist: '', year: '' });
  });

  it("don't include the file name shown as a title", () => {
    const untitled = song({ name: '03-file' });
    expect(displayTitle(untitled)).toBe('03-file');
    expect(changesTo(untitled, initialValues(untitled))).toEqual({});
  });
});

describe('changes to several songs', () => {
  it('leave out the empty fields, also a year typed and erased', () => {
    expect(bulkChanges({ title: '', artist: 'Me', album: ' ', year: '' })).toEqual({ artist: 'Me' });
    expect(bulkChanges({ title: '', artist: '', album: '', year: 2020 })).toEqual({ year: '2020' });
  });
});

describe('the list', () => {
  const files = [song({ name: '2-zed', title: 'Zed', artist: 'B' }), song({ name: 'apple' }), song({ name: 'm', title: 'Mid', artist: 'A' })];

  it('is sorted, by file name for a song without title', () => {
    expect(searchAndSort(files, '', 'title').map(displayTitle)).toEqual(['apple', 'Mid', 'Zed']);
    expect(searchAndSort(files, '', 'artist').map(displayTitle)).toEqual(['apple', 'Mid', 'Zed']);
  });

  it('is searched in all that shows', () => {
    expect(searchAndSort(files, 'APP', 'title').map(displayTitle)).toEqual(['apple']);
    expect(searchAndSort(files, 'b', 'title').map(displayTitle)).toEqual(['Zed']);
  });
});

describe('breadcrumbs', () => {
  const paths = (dir: string) => breadcrumbs(dir).map(crumb => crumb.path);

  it('go from the root to the folder', () => {
    expect(paths('/Users/me/Music')).toEqual(['/', '/Users', '/Users/me', '/Users/me/Music']);
    expect(paths('/')).toEqual(['/']);
    expect(paths('')).toEqual([]);
  });

  it('work on Windows', () => {
    expect(paths('C:\\Users\\me')).toEqual(['C:\\', 'C:\\Users', 'C:\\Users\\me']);
    expect(paths('\\\\nas\\music\\Album')).toEqual(['\\\\nas\\music\\', '\\\\nas\\music\\Album']);
  });
});
