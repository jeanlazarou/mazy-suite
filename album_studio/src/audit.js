import { checkAlbum, checkDescription, fileTheme, lyricsPath, sortIssues } from './description.js';
import { dataUrl, dataUrlOfLink, exists, inPool, loadJson, loadText } from './data.js';

const issue = (level, text, line = null) => ({ level, text, line });

const quoteList = (titles) => titles.map((t) => `“${t}”`).join(', ');

// Everything the studio knows about one album of albums.json: its files, the
// theme its description is drawn with, and the problems found in them.
export async function auditAlbum(entry) {
  const { name } = entry;
  const ext = entry.image || 'jpg';
  const issues = [];

  const result = {
    name,
    title: name,
    color: entry.color ?? null,
    cover: await dataUrl(`${name}.${ext}`),
    songs: [],
    md: null,
    htmlDescription: false,
    file: fileTheme(null),
    issues,
  };

  if (!entry.color) {
    issues.push(issue('info', 'no `color` in albums.json: in the player’s By color view the album is filed with the white ones'));
  }

  const [hasCover, hasBigCover] = await Promise.all([
    exists(result.cover),
    exists(await dataUrl(`${name}-500.${ext}`)),
  ]);

  if (!hasCover) issues.push(issue('error', `no cover \`${name}.${ext}\``));
  if (!hasBigCover) issues.push(issue('warning', `no large cover \`${name}-500.${ext}\`, which the album summary shows`));

  const album = await loadJson(`${name}.json`);

  if (album.error) {
    issues.push(
      issue('error', album.error === 'missing' ? `no album file \`${name}.json\`` : `\`${name}.json\` is not valid JSON: ${album.error}`)
    );

    return { ...result, issues: sortIssues(issues) };
  }

  issues.push(...checkAlbum(album.value));

  const songs = Array.isArray(album.value?.playlist) ? album.value.playlist : [];

  result.title = album.value?.title || name;
  result.songs = songs;
  result.htmlDescription = Boolean(album.value?.htmlDescription);

  const titled = songs.filter((song) => song.title);
  const lyrics = await inPool(titled, 6, async (song) => exists(await dataUrl(lyricsPath(song.title))));
  const noLyrics = titled.filter((_, index) => !lyrics[index]).map((song) => song.title);

  if (noLyrics.length > 0) {
    issues.push(
      issue('info', `no lyrics file for ${noLyrics.length === 1 ? '1 song' : `${noLyrics.length} songs`}: ${quoteList(noLyrics)}`)
    );
  }

  if (result.htmlDescription) {
    if (!(await exists(await dataUrl(`${name}.html`)))) {
      issues.push(issue('error', `the album asks for an HTML description, and there is no \`${name}.html\``));
    }

    return { ...result, issues: sortIssues(issues) };
  }

  const md = await loadText(`${name}.md`);

  if (md === null) {
    issues.push(issue('info', `no description file \`${name}.md\``));

    return { ...result, issues: sortIssues(issues) };
  }

  result.md = md;
  result.file = fileTheme(md);

  const description = checkDescription(md, songs);

  issues.push(...description.issues);

  const found = await inPool(description.images, 4, async ({ src }) => exists(await dataUrlOfLink(src)));

  description.images.forEach(({ src, line }, index) => {
    if (!found[index]) issues.push(issue('error', `the image \`${src}\` is not in the data folder`, line));
  });

  return { ...result, issues: sortIssues(issues) };
}
