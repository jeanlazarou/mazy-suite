import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useMixStore } from '../src/state/store';
import { saveMix } from '../src/actions/save_mix';
import { putDataFile } from '../src/api';
import { downloadBlob } from '../src/utils';

vi.mock('../src/api', async (original) => ({ ...(await original()), putDataFile: vi.fn(async () => true) }));
vi.mock('../src/utils', async (original) => ({ ...(await original()), downloadBlob: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  useMixStore.setState({ song: { album: 'an-album', title: 'A Song' }, shared: null, toast: null });
});

describe('saving the mix', () => {
  it('writes a suite song next to its stems', async () => {
    await saveMix();
    expect(putDataFile.mock.calls[0][0]).toBe('stems/an-album/A Song/mix.json');
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('downloads a shared song, even when its mix names an album', async () => {
    useMixStore.setState({ shared: { dir: 'songs/a-song', title: 'A Song' } });
    await saveMix();
    expect(putDataFile).not.toHaveBeenCalled();
    expect(downloadBlob.mock.calls[0][1]).toBe('mix.json');
    expect(useMixStore.getState().toast).toBeNull();
  });
});
