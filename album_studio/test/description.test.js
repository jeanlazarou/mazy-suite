import { describe, expect, it } from 'vitest';

import {
  checkAlbum,
  checkDescription,
  closest,
  fileTheme,
  lyricsPath,
  scanDescription,
  sortIssues,
  withTheme,
} from '../src/description.js';

const songs = [
  { title: 'Big Three', url: '/a.mp3', authors: ['Jean'] },
  { title: 'Glass Door*', url: '/b.mp3', authors: ['Jean'] },
];

const texts = (issues) => issues.map((i) => `${i.level}@${i.line}: ${i.text}`);

describe('fileTheme', () => {
  it('is the default without a marker', () => {
    expect(fileTheme('# Album\n')).toEqual({ theme: 'default', raw: null, line: null, known: true });
    expect(fileTheme(null).theme).toBe('default');
  });

  it('reads the first marker, whatever its case', () => {
    expect(fileTheme('# A\n$THEME: Garnet\n$THEME:neon\n')).toMatchObject({ theme: 'garnet', line: 2, known: true });
  });

  it('falls back to the default for an unknown name, as the player does', () => {
    expect(fileTheme('$THEME:sleve\n')).toMatchObject({ theme: 'default', raw: 'sleve', known: false });
  });

  it('does not see a marker inside a style block', () => {
    expect(fileTheme('<style>\n$THEME:neon\n</style>\n').theme).toBe('default');
  });
});

describe('withTheme', () => {
  it('replaces the first marker and keeps everything else', () => {
    expect(withTheme('# A\n  $THEME:plum\ntext\n$THEME:neon\n', 'garnet')).toBe('# A\n  $THEME:garnet\ntext\n$THEME:neon\n');
  });

  it('adds a marker on top when there is none', () => {
    expect(withTheme('# A\n', 'orbit')).toBe('$THEME:orbit\n\n# A\n');
  });

  it('keeps Windows line breaks', () => {
    expect(withTheme('$THEME:plum\r\n# A\r\n', 'dusk')).toBe('$THEME:dusk\r\n# A\r\n');
    expect(withTheme('# A\r\n', 'dusk')).toBe('$THEME:dusk\r\n\r\n# A\r\n');
  });
});

describe('scanDescription', () => {
  it('reads style blocks the way the player does', () => {
    const { lines, blocks } = scanDescription('a\n<style>\nb {}\n</style>\nc');

    expect(lines.map((l) => l.kind)).toEqual(['content', 'style', 'style', 'style', 'content']);
    expect(blocks).toEqual([{ open: 2, close: 4, sameLine: false }]);
  });

  it('lets a one-line block run on to the next closing tag', () => {
    const { lines, blocks } = scanDescription('<style>b {}</style>\nc\nd');

    expect(lines.map((l) => l.kind)).toEqual(['style', 'style', 'style']);
    expect(blocks).toEqual([{ open: 1, close: null, sameLine: true }]);
  });
});

describe('checkDescription', () => {
  it('finds nothing wrong in a good file', () => {
    const md = '$THEME:prism\n# A\n![c](a.jpg "A")\n1. $T:Big Three\n   - $AC\n   - $COLOR:#FFBF00 Amber\n1. $T:Glass Door\\*\n';

    expect(checkDescription(md, songs)).toEqual({ issues: [], images: [{ src: 'a.jpg', line: 3 }] });
  });

  it('reports an unknown theme with the one that was meant', () => {
    const { issues } = checkDescription('$THEME:sleve\n', songs);

    expect(texts(issues)).toEqual(['error@1: `$THEME:sleve` is not a theme, the player falls back to `default` (did you mean `sleeve`?)']);
  });

  it('reports the markers that do not count', () => {
    const { issues } = checkDescription('$THEME:neon\n$THEME:plum\n', songs);

    expect(texts(issues)).toEqual(['warning@2: another `$THEME:plum`: only the first one, on line 1, counts']);
  });

  it('reports a song title that is not in the album, and the songs left out', () => {
    const { issues } = checkDescription('1. $T:Big Three \n', songs);

    expect(texts(issues)).toEqual([
      'error@1: `$T:Big Three ` is no song of the album, so its `$A`, `$C` and `$AC` come out empty (did you mean “Big Three”, written `$T:Big Three`?)',
      'info@null: 2 songs are not in the description: “Big Three”, “Glass Door*”',
    ]);
  });

  it('shows how to write a title holding a star', () => {
    const { issues } = checkDescription('1. $T:Glass Door\n1. $T:Big Three\n', songs);

    expect(issues[0].text).toContain('(did you mean “Glass Door*”, written `$T:Glass Door\\*`?)');
  });

  it('says nothing about songs left out of a description that names none', () => {
    expect(checkDescription('# Just words\n', songs).issues).toEqual([]);
  });

  it('reports colours the player ignores', () => {
    const md = '- $COLOR:#FFF\n1. $T:Big Three\n   - $COLOR:amber\n   - $COLOR:#FFBF00\n   - $COLOR:#000000\n';

    expect(texts(checkDescription(md, songs).issues)).toEqual([
      'warning@1: `$COLOR:` before the first song belongs to no song: ignored',
      'warning@3: `$COLOR:amber` is not a colour code (`#rgb` or `#rrggbb`): ignored',
      'warning@5: a second `$COLOR:` for the same song: only the first one counts',
      'info@null: 1 song is not in the description: “Glass Door*”',
    ]);
  });

  it('reports style blocks that swallow the rest of the file', () => {
    expect(texts(checkDescription('# A\n<style>\nb {}\n# B\n', songs).issues)).toEqual([
      'error@2: `<style>` is never closed: lines 3–4 are read as CSS and not shown',
    ]);
    expect(texts(checkDescription('<style>b {}</style>\n# A\n# B\n', songs).issues)).toEqual([
      'error@1: `<style>` and `</style>` are on the same line: the player only looks for `</style>` on the lines after it, so lines 2–3 are read as CSS and not shown',
    ]);
  });

  it('reports images given as full addresses', () => {
    const { issues, images } = checkDescription('![x](https://example.com/a.png)\n', songs);

    expect(images).toEqual([]);
    expect(texts(issues)).toEqual([
      'error@1: the image `https://example.com/a.png` cannot load: the player puts the data folder in front of every image path',
    ]);
  });
});

describe('checkAlbum', () => {
  it('reports what would break the player', () => {
    expect(texts(checkAlbum({ title: 'A', playlist: [{ title: 'X', url: '/x.mp3' }] }))).toEqual([
      "error@null: “X” has no `authors` list, which the player's track cards, timeline and description expect on every song",
    ]);
    expect(checkAlbum({ title: 'A' })[0].level).toBe('error');
  });
});

describe('helpers', () => {
  it('names the lyrics file as the player does', () => {
    expect(lyricsPath('Glass Door*')).toBe('lyrics/Glass Door.srt');
  });

  it('finds a close name, or none', () => {
    expect(closest('orbitt', ['orbit', 'prism'])).toBe('orbit');
    expect(closest('completely else', ['orbit'])).toBe(null);
    expect(closest('The Big Three', ['Big Three', 'Rush Me'])).toBe('Big Three');
    expect(closest('I', ['If Only'])).toBe(null);
  });

  it('puts errors first, then by line', () => {
    const sorted = sortIssues([
      { level: 'info', line: 1 },
      { level: 'error', line: 9 },
      { level: 'error', line: 2 },
    ]);

    expect(sorted.map((i) => `${i.level}${i.line}`)).toEqual(['error2', 'error9', 'info1']);
  });
});
