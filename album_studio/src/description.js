import { DEFAULT_THEME, DESCRIPTION_THEMES, colorMarker, themeMarker } from './player.js';

// The lines of a description file as the player reads them (`preProcessDescription`
// in player/src/api.js). A line holding `<style>` opens a style block and is
// dropped whole; the block then runs to the next line holding `</style>`. The
// closing tag is only looked for on the lines after the opening one, so a
// block written on one line runs on until the next `</style>`, or to the end.
export function scanDescription(md) {
  const lines = md.split('\n');
  const blocks = [];
  let open = null;

  const kinds = lines.map((text, index) => {
    if (/<style>/.test(text)) {
      if (open === null) {
        open = { open: index + 1, close: null, sameLine: /<\/style>/.test(text) };
        blocks.push(open);
      }
      return 'style';
    }

    if (open !== null) {
      if (/<\/style>/.test(text)) {
        open.close = index + 1;
        open = null;
      }
      return 'style';
    }

    return 'content';
  });

  return {
    lines: lines.map((text, index) => ({ text, number: index + 1, kind: kinds[index] })),
    blocks,
  };
}

function contentLines(md) {
  return scanDescription(md).lines.filter((line) => line.kind === 'content');
}

export function themeMarkers(md) {
  return contentLines(md)
    .map((line) => ({ line: line.number, raw: themeMarker(line.text) }))
    .filter((marker) => marker.raw !== null);
}

// The theme the player draws the file with: the first marker counts, an
// unknown or empty name falls back to the default.
export function fileTheme(md) {
  const [first] = md === null ? [] : themeMarkers(md);

  if (!first) return { theme: DEFAULT_THEME, raw: null, line: null, known: true };

  const name = first.raw.trim().toLowerCase();
  const known = name === '' || DESCRIPTION_THEMES.includes(name);

  return {
    theme: known && name ? name : DEFAULT_THEME,
    raw: first.raw,
    line: first.line,
    known,
  };
}

// The file with `theme` in its first marker, or a marker added on top
export function withTheme(md, theme) {
  const [first] = themeMarkers(md);

  if (!first) {
    const eol = md.includes('\r\n') ? '\r\n' : '\n';

    return `$THEME:${theme}${eol}${eol}${md}`;
  }

  const lines = md.split('\n');
  const old = lines[first.line - 1];
  const indent = old.match(/^[ \t]*/)[0];
  const cr = old.endsWith('\r') ? '\r' : '';

  lines[first.line - 1] = `${indent}$THEME:${theme}${cr}`;

  return lines.join('\n');
}

export function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);

  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;

    for (let j = 1; j <= b.length; j++) {
      const above = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }

  return row[b.length];
}

const loose = (text) => text.trim().replace(/\s+/g, ' ').toLowerCase();

// the closest name, when one is close enough to be the one that was meant
export function closest(name, candidates) {
  const exact = candidates.find((candidate) => loose(candidate) === loose(name));

  if (exact) return exact;

  let best = null;

  candidates.forEach((candidate) => {
    const d = distance(loose(name), loose(candidate));

    if (d <= 2 && (!best || d < best.d)) best = { candidate, d };
  });

  if (best) return best.candidate;

  // one inside the other: "The Big Three" for "Big Three"
  const inside = candidates
    .filter((candidate) => {
      const [a, b] = [loose(name), loose(candidate)];
      const shorter = a.length < b.length ? a : b;

      return shorter.length >= 4 && (a.includes(b) || b.includes(a));
    })
    .sort((a, b) => b.length - a.length);

  return inside[0] ?? null;
}

// how a song title is written after `$T:`, where a `*` must be escaped
const written = (title) => `$T:${title.replace('*', '\\*')}`;

const IMAGE = /!\[[^\]]*\]\(\s*<?([^\s)>]+)>?/g;

const issue = (level, text, line = null) => ({ level, text, line });

// Problems in a description that the player would not report, or only in the
// console. Images are returned for the caller to check that they exist: the
// player looks for every one of them in the data folder.
export function checkDescription(md, songs = []) {
  const issues = [];
  const images = [];
  const { lines, blocks } = scanDescription(md);
  const titles = songs.map((song) => song.title).filter(Boolean);
  // a file ending with a line break has one more, empty, line after it
  const total = /^\r?$/.test(lines.at(-1)?.text ?? '') ? lines.length - 1 : lines.length;

  blocks.forEach(({ open, close, sameLine }) => {
    const until = close ?? total;
    const hidden = until > open ? (until === open + 1 ? `line ${until}` : `lines ${open + 1}–${until}`) : null;

    if (sameLine) {
      if (hidden) {
        issues.push(
          issue(
            'error',
            `\`<style>\` and \`</style>\` are on the same line: the player only looks for \`</style>\` on the lines after it, so ${hidden} ${until === open + 1 ? 'is' : 'are'} read as CSS and not shown`,
            open
          )
        );
      }
    } else if (close === null) {
      issues.push(
        issue(
          'error',
          `\`<style>\` is never closed: ${hidden ? `${hidden} ${until === open + 1 ? 'is' : 'are'} read as CSS and not shown` : 'the block is empty'}`,
          open
        )
      );
    }
  });

  const markers = themeMarkers(md);

  if (markers.length > 0) {
    const [first, ...others] = markers;
    const name = first.raw.trim().toLowerCase();

    if (name === '') {
      issues.push(issue('warning', '`$THEME:` names no theme: the default rendering is used', first.line));
    } else if (!DESCRIPTION_THEMES.includes(name)) {
      const near = closest(name, DESCRIPTION_THEMES);

      issues.push(
        issue(
          'error',
          `\`$THEME:${first.raw}\` is not a theme, the player falls back to \`${DEFAULT_THEME}\`${near ? ` (did you mean \`${near}\`?)` : ''}`,
          first.line
        )
      );
    }

    others.forEach((marker) =>
      issues.push(
        issue('warning', `another \`$THEME:${marker.raw}\`: only the first one, on line ${first.line}, counts`, marker.line)
      )
    );
  }

  let songIndex = -1;
  const named = new Set();
  const colored = new Set();

  lines.forEach(({ text, number, kind }) => {
    if (kind !== 'content' || themeMarker(text) !== null) return;

    const song = text.match(/\$T:(.*)/);

    if (song) {
      const title = song[1].replace('\\*', '*');

      songIndex += 1;
      named.add(title);

      if (!titles.includes(title)) {
        const near = closest(title, titles);

        issues.push(
          issue(
            'error',
            `\`$T:${title}\` is no song of the album, so its \`$A\`, \`$C\` and \`$AC\` come out empty${near ? ` (did you mean “${near}”, written \`${written(near)}\`?)` : ''}`,
            number
          )
        );
      }
      return;
    }

    const color = colorMarker(text);

    if (color) {
      if (color.hex === null) {
        issues.push(issue('warning', `\`$COLOR:${color.text}\` is not a colour code (\`#rgb\` or \`#rrggbb\`): ignored`, number));
      } else if (songIndex < 0) {
        issues.push(issue('warning', '`$COLOR:` before the first song belongs to no song: ignored', number));
      } else if (colored.has(songIndex)) {
        issues.push(issue('warning', 'a second `$COLOR:` for the same song: only the first one counts', number));
      } else {
        colored.add(songIndex);
      }
      return;
    }

    for (const [, src] of text.matchAll(IMAGE)) {
      if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(src)) {
        issues.push(
          issue('error', `the image \`${src}\` cannot load: the player puts the data folder in front of every image path`, number)
        );
      } else {
        images.push({ src, line: number });
      }
    }
  });

  if (named.size > 0) {
    const missing = titles.filter((title) => !named.has(title));

    if (missing.length > 0) {
      issues.push(
        issue(
          'info',
          `${missing.length === 1 ? '1 song is' : `${missing.length} songs are`} not in the description: ${missing.map((t) => `“${t}”`).join(', ')}`
        )
      );
    }
  }

  return { issues, images };
}

// Problems in an album's JSON file that would break the player
export function checkAlbum(album) {
  if (!album || !Array.isArray(album.playlist)) {
    return [issue('error', 'the album file has no `playlist` list: the player cannot open it')];
  }

  const issues = [];

  if (!album.title) issues.push(issue('warning', 'the album file has no `title`'));

  album.playlist.forEach((song, index) => {
    const name = song.title ? `“${song.title}”` : `song ${index + 1}`;

    if (!song.title) issues.push(issue('error', `song ${index + 1} has no \`title\``));
    if (!song.url) issues.push(issue('error', `${name} has no \`url\``));
    if (!Array.isArray(song.authors)) {
      issues.push(
        issue('error', `${name} has no \`authors\` list, which the player's track cards, timeline and description expect on every song`)
      );
    }
  });

  return issues;
}

// the lyrics file the player looks for (`loadLyrics` in player/src/api.js)
export function lyricsPath(title) {
  return `lyrics/${title.replace(/[+*]/, '')}.srt`;
}

const LEVELS = ['error', 'warning', 'info'];

export function sortIssues(issues) {
  return [...issues].sort(
    (a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || (a.line ?? 0) - (b.line ?? 0)
  );
}

export function countIssues(issues) {
  return LEVELS.reduce((counts, level) => {
    counts[level] = issues.filter((i) => i.level === level).length;
    return counts;
  }, {});
}
