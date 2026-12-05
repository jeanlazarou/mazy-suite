import { afterEach, describe, expect, it, vi } from 'vitest';

import { answers, defaultPlayerUrl, playerOrigin, previewUrl } from '../src/preview.js';

describe('answers', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is true when anything answers, and false when the connection is refused', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ type: 'opaque' }));
    expect(await answers('http://localhost:3000/')).toBe(true);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('NetworkError')));
    expect(await answers('http://localhost:3000/')).toBe(false);
  });

  it('is false for an address that is not one', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({}));
    expect(await answers('http://', 'http://x/')).toBe(false);
  });
});

describe('previewUrl', () => {
  it('asks the player for one album’s description, drawn as the view says', () => {
    const url = previewUrl('http://localhost:3000/', 'chapter-22', {
      theme: 'garnet',
      timeline: true,
      dark: false,
      mobile: false,
    });

    expect(url).toBe(
      'http://localhost:3000/?list=chapter-22&preview=description&theme=garnet&timeline=1&dark=0&mobile=0'
    );
  });

  it('resolves a player given relative to the studio', () => {
    const url = previewUrl('../player/', 'x', { theme: 'neon' }, 'https://example.org/suite/album_studio/');

    expect(url.startsWith('https://example.org/suite/player/?list=x&')).toBe(true);
  });
});

describe('player address', () => {
  it('is the sibling folder on the suite’s site, the dev server otherwise', () => {
    expect(defaultPlayerUrl('..')).toBe('../player/');
    expect(defaultPlayerUrl('.')).toBe('http://localhost:3000/');
  });

  it('has an origin, unless it is no address', () => {
    expect(playerOrigin('http://localhost:3000/')).toBe('http://localhost:3000');
    expect(playerOrigin('http://', 'http://x/')).toBe(null);
  });
});
