# Album Studio

Choose how an album's description looks in the [player](../player) without
editing the file, uploading it and reloading the player for every try. The
studio shows the album with every description theme at once, two of them side
by side at full size, with the timeline, dark mode and the phone layout one
click away, and it remembers what you looked at and what you thought of it.
When you have decided, it gives you the description file with the new
`$THEME:` line, ready to put in place.

It also checks each album's files for the mistakes the player does not report:
a song title in the description that is not in the album, a misspelled theme, a
style block that hides the rest of the page, missing covers, images and lyrics.

The studio never draws a description itself. Every preview is the player's own
description panel, in a frame (the player's
[preview mode](../player/README.md#previewing-a-description)), so what you see
is exactly what the player will show.

![Choosing a theme for "Skip On Back": the albums on the left with the theme each one uses, every theme drawn small along the top with liner marked B, the themes looked at so far in a row under them, then garnet in A beside liner in B, both in dark mode](docs/screenshots/studio.png)

## Quick start

```bash
scripts/link_data.sh library album_studio player   # or demo, from the suite's root

cd player && pnpm dev                 # the player draws the previews, on port 3000
cd album_studio && pnpm install && pnpm dev   # http://localhost:3100
```

Both must run: the studio has no previews of its own. Until the player
answers, the studio says so in place of the previews and keeps trying; they
appear as soon as the player is up, without a reload. The player must be
version 6.12.0 or later: the header shows its version once it answers, or says
that what answers is not a player with the preview mode (another app on port
3000, for instance).

## The screen

- **Albums**, on the left: each with the theme its description uses today and
  a count of its errors and warnings. An album you downloaded with another
  theme shows both, `liner → garnet ↓`, until the new file is in the data
  folder (see [Choosing a theme](#choosing-a-theme)). The filter matches names,
  titles and themes (type `default` to see the albums that have no theme yet).
- **Checks**: one line, opened when there is an error. See [Checks](#checks).
- **Every theme**: the album drawn small with each theme, using A's timeline and
  dark switches. Click one to show it in **A**, shift-click (or its **B**
  button) to show it in **B**. The theme the file uses is marked *file*.
- **Looked at**: the themes you have shown in A or B for this album, oldest
  first, with your notes and a ↓ on the ones you downloaded. This is what
  answers *how did the previous one look?* Click one to bring it back.
- **A and B**: the two themes being compared, each with its own switches:
  **timeline**, **dark**, **phone** (a phone's width and the player's phone
  layout). Beside the theme, a tag says how it stands against the
  description file: *in the file* (green), *not saved · file: …* (yellow), or *↓ not in the data folder yet* (violet) for the theme you
  downloaded last. The note field keeps a note about that theme for that album.
  **A | B** shows both, **A** or **B** one of them at full size.

The desktop previews are drawn at 1280 pixels wide, as in the player, and
scaled down into their box; switch to **A** or **B** to see one at full size.

### Keys

| Key       | Does                                                          |
| --------- | ------------------------------------------------------------- |
| ← →       | A to the previous / next theme                                |
| ⇧ ← →     | the same for B                                                |
| x         | flip between A and B, shown one at a time, once B has a theme |

## Choosing a theme

**↓ .md** in A or B downloads the album's description file with that theme: the
first `$THEME:` line is changed, or one is added on top when there was none, and
nothing else in the file is touched. Put it in the data folder in place of the
old one, upload it as usual, then press **reload** in the studio: it reads the
album's files again, and the file's theme is marked *file*.

Until then, the studio shows the download in violet: at the top, next to the
file's theme (*downloaded: garnet 17:28, not in the data folder yet*), after the
file's theme in the album list, and as a violet ↓ on its thumbnail and in
**Looked at**. Only the last download counts. The mark goes once the file read
back has that theme; **forget** drops it when you keep the file as it is.

The button is greyed out when the file already uses that theme, and for an
album with an HTML description or no description at all.

## Checks

| Level   | Found                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------- |
| error   | a `$T:` title that is not a song of the album (its `$A`, `$C`, `$AC` come out empty), with the title that was probably meant |
| error   | an unknown `$THEME:` name, which the player replaces with `default`                             |
| error   | a `<style>` never closed, or opened and closed on one line: the lines after it are read as CSS  |
| error   | an image that is not in the data folder, or given as a full address (the player puts the data folder in front of every image path) |
| error   | no cover, no album file, an album file that is not JSON, a song without `title`, `url` or `authors` |
| warning | a second `$THEME:` (only the first counts), a `$COLOR:` that is not a colour code, comes before the first song or is a song's second |
| warning | no large cover (`<album>-500.<ext>`), which the album summary shows                             |
| note    | songs not in the description, songs without a lyrics file, no description file, no album `color` |

**Checks** at the top of the page lists them for every album, with how many
albums use each theme.

## What it remembers

The player address, the album you were on and, for each album, A and B, the
themes you looked at, your notes and your downloads. They are kept in this
browser (`localStorage`, under `album-studio`), so another browser or another
address of the studio starts afresh.

## The player address

Locally the studio looks for the player at `http://localhost:3000/`; on the
suite's site, at `../player/`. Any player with the preview mode will do,
including a deployed one, but the checks and the downloaded file always come
from the studio's own data folder.

## Development

```bash
pnpm test     # vitest
pnpm build
```

The list of themes, the way a `$THEME:` or `$COLOR:` marker is read and the
preview's messages are imported from the player's sources
([src/player.js](src/player.js)), so the studio cannot fall out of step with the
player it is built with.
